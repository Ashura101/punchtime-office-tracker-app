// TurboModule backing src/native/NativePunchBridge.ts.
// Stores JSON strings in the App Group so the widget extension can read/write them too.
#import <Foundation/Foundation.h>
#import <PunchTimeSpec/PunchTimeSpec.h>

static NSString *const kAppGroup = @"group.com.punchtime.shared";

@interface RCTPunchBridge : NSObject <NativePunchBridgeSpec>
@end

@implementation RCTPunchBridge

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

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativePunchBridgeSpecJSI>(params);
}

@end
