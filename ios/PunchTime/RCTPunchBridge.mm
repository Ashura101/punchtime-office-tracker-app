// TurboModule backing src/native/NativePunchBridge.ts.
// Stores JSON strings in the App Group so the widget extension can read/write them too,
// and handles the Files pickers used by Settings → Backup & export.
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <React/RCTUtils.h>
#import <PunchTimeSpec/PunchTimeSpec.h>

static NSString *const kAppGroup = @"group.com.punchtime.shared";

typedef NS_ENUM(NSInteger, PunchPickerMode) { PunchPickerSave, PunchPickerOpen };

@interface RCTPunchBridge : NSObject <NativePunchBridgeSpec, UIDocumentPickerDelegate>
@end

@implementation RCTPunchBridge {
  RCTPromiseResolveBlock _resolve;
  RCTPromiseRejectBlock _reject;
  PunchPickerMode _mode;
}

+ (NSString *)moduleName
{
  return @"NativePunchBridge";
}

- (NSUserDefaults *)store
{
  static NSUserDefaults *defaults;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    defaults = [[NSUserDefaults alloc] initWithSuiteName:kAppGroup] ?: [NSUserDefaults standardUserDefaults];
  });
  return defaults;
}

- (NSString *_Nullable)getItem:(NSString *)key
{
  return [[self store] stringForKey:key];
}

- (void)setItem:(NSString *)key value:(NSString *)value
{
  [[self store] setObject:value forKey:key];
}

- (void)reloadWidgets
{
  // Swift class (WidgetCenter has no ObjC API). Looked up at runtime so we don't need
  // PunchTime-Swift.h, which drags in React headers via SceneDelegate.
  Class reloader = NSClassFromString(@"PunchWidgetReloader");
  SEL sel = NSSelectorFromString(@"reloadAll");
  if ([reloader respondsToSelector:sel]) {
    ((void (*)(id, SEL))[reloader methodForSelector:sel])(reloader, sel);
  }
}

#pragma mark - System status

/** Calls a class method on the Swift PunchWidgetReloader (looked up at runtime, see reloadWidgets). */
static id PunchReloaderCall(NSString *selector)
{
  Class reloader = NSClassFromString(@"PunchWidgetReloader");
  SEL sel = NSSelectorFromString(selector);
  return [reloader respondsToSelector:sel] ? reloader : nil;
}

- (NSString *)systemStatus
{
  Class reloader = PunchReloaderCall(@"notificationsEnabled");
  BOOL enabled = NO;
  if (reloader) {
    SEL sel = NSSelectorFromString(@"notificationsEnabled");
    enabled = ((BOOL (*)(id, SEL))[reloader methodForSelector:sel])(reloader, sel);
  }
  BOOL live = NO;
  Class liveReloader = PunchReloaderCall(@"liveActivitiesEnabled");
  if (liveReloader) {
    SEL sel = NSSelectorFromString(@"liveActivitiesEnabled");
    live = ((BOOL (*)(id, SEL))[liveReloader methodForSelector:sel])(liveReloader, sel);
  }
  return [NSString stringWithFormat:@"{\"notifications\":%@,\"exactAlarms\":true,\"canAddTile\":false,\"tileAdded\":false,\"liveUpdates\":%@}",
                                    enabled ? @"true" : @"false", live ? @"true" : @"false"];
}

- (void)openSystemSettings:(NSString *)kind
{
  dispatch_async(dispatch_get_main_queue(), ^{
    // Live Activities have their own switch on the app's page in Settings.
    NSURL *url = [NSURL URLWithString:[kind isEqualToString:@"liveUpdates"] ? UIApplicationOpenSettingsURLString
                                                                             : UIApplicationOpenNotificationSettingsURLString];
    [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
  });
}

- (void)requestNotifications:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  Class reloader = PunchReloaderCall(@"requestNotifications:");
  if (!reloader) {
    resolve(@NO);
    return;
  }
  SEL sel = NSSelectorFromString(@"requestNotifications:");
  void (^done)(BOOL) = ^(BOOL granted) {
    resolve(@(granted));
  };
  ((void (*)(id, SEL, id))[reloader methodForSelector:sel])(reloader, sel, done);
}

- (void)requestAddTile:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  resolve(@NO); // Android only
}

- (void)setTileEnabled:(BOOL)enabled resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  resolve(@NO); // Android only
}

#pragma mark - Files

/** Settles a picker that never reported back, then remembers the new promise. */
- (void)beginWithMode:(PunchPickerMode)mode resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  if (_resolve) {
    _resolve(_mode == PunchPickerSave ? (id)@NO : (id)[NSNull null]);
  }
  _resolve = resolve;
  _reject = reject;
  _mode = mode;
}

- (void)finish:(id)value
{
  RCTPromiseResolveBlock resolve = _resolve;
  _resolve = nil;
  _reject = nil;
  if (resolve) {
    resolve(value);
  }
}

- (void)fail:(NSString *)message
{
  RCTPromiseRejectBlock reject = _reject;
  _resolve = nil;
  _reject = nil;
  if (reject) {
    reject(@"file_error", message, nil);
  }
}

- (void)present:(UIViewController *)vc
{
  UIViewController *top = RCTPresentedViewController();
  if (!top) {
    [self fail:@"PunchTime isn't in the foreground."];
    return;
  }
  [top presentViewController:vc animated:YES completion:nil];
}

/** Writes data to a temp file and opens the Files "Save to" sheet for it. */
- (void)exportData:(NSData *)data fileName:(NSString *)fileName
{
  NSURL *url = [[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:fileName];
  NSError *err = nil;
  if (![data writeToURL:url options:NSDataWritingAtomic error:&err]) {
    [self fail:err.localizedDescription ?: @"Couldn't write the file."];
    return;
  }
  UIDocumentPickerViewController *picker =
      [[UIDocumentPickerViewController alloc] initForExportingURLs:@[ url ] asCopy:YES];
  picker.delegate = self;
  [self present:picker];
}

- (void)saveFile:(NSString *)fileName
        mimeType:(NSString *)mimeType
         content:(NSString *)content
         resolve:(RCTPromiseResolveBlock)resolve
          reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self beginWithMode:PunchPickerSave resolve:resolve reject:reject];
    [self exportData:[content dataUsingEncoding:NSUTF8StringEncoding] fileName:fileName];
  });
}

- (void)openTextFile:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self beginWithMode:PunchPickerOpen resolve:resolve reject:reject];
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc]
        initForOpeningContentTypes:@[ UTTypeJSON, UTTypePlainText, UTTypeData ]
                            asCopy:YES];
    picker.delegate = self;
    [self present:picker];
  });
}

- (void)exportPdf:(NSString *)fileName
             html:(NSString *)html
          resolve:(RCTPromiseResolveBlock)resolve
           reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self beginWithMode:PunchPickerSave resolve:resolve reject:reject];

    // A4 at 72 dpi with ~16 mm margins.
    CGRect paper = CGRectMake(0, 0, 595.2, 841.8);
    CGRect printable = CGRectInset(paper, 45, 45);
    UIMarkupTextPrintFormatter *fmt = [[UIMarkupTextPrintFormatter alloc] initWithMarkupText:html];
    UIPrintPageRenderer *renderer = [UIPrintPageRenderer new];
    [renderer addPrintFormatter:fmt startingAtPageAtIndex:0];
    [renderer setValue:[NSValue valueWithCGRect:paper] forKey:@"paperRect"];
    [renderer setValue:[NSValue valueWithCGRect:printable] forKey:@"printableRect"];

    NSMutableData *pdf = [NSMutableData data];
    UIGraphicsBeginPDFContextToData(pdf, paper, nil);
    [renderer prepareForDrawingPages:NSMakeRange(0, renderer.numberOfPages)];
    for (NSInteger i = 0; i < renderer.numberOfPages; i++) {
      UIGraphicsBeginPDFPage();
      [renderer drawPageAtIndex:i inRect:UIGraphicsGetPDFContextBounds()];
    }
    UIGraphicsEndPDFContext();

    [self exportData:pdf fileName:fileName];
  });
}

#pragma mark - UIDocumentPickerDelegate

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls
{
  if (_mode == PunchPickerSave) {
    [self finish:@YES];
    return;
  }
  NSURL *url = urls.firstObject;
  if (!url) {
    [self finish:[NSNull null]];
    return;
  }
  BOOL scoped = [url startAccessingSecurityScopedResource];
  NSError *err = nil;
  NSString *text = [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:&err];
  if (scoped) {
    [url stopAccessingSecurityScopedResource];
  }
  if (text) {
    [self finish:text];
  } else {
    [self fail:@"Couldn't read that file."];
  }
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller
{
  [self finish:_mode == PunchPickerSave ? (id)@NO : (id)[NSNull null]];
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativePunchBridgeSpecJSI>(params);
}

@end
