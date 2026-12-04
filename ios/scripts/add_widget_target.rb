# Adds the PunchWidgets WidgetKit extension + App Group wiring to PunchTime.xcodeproj.
# Idempotent: safe to re-run. Usage (from ios/):  ruby scripts/add_widget_target.rb
require 'xcodeproj'

APP_ID = ENV.fetch('APP_BUNDLE_ID', 'com.punchtime.app')
EXT_NAME = 'PunchWidgetsExtension'

proj = Xcodeproj::Project.open(File.join(__dir__, '..', 'PunchTime.xcodeproj'))
app = proj.targets.find { |t| t.name == 'PunchTime' } or abort 'PunchTime target not found'

# ── App target: bundle id, entitlements, iOS 17, native bridge files ─────────
app.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = APP_ID
  s['CODE_SIGN_ENTITLEMENTS'] = 'PunchTime/PunchTime.entitlements'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '17.0'
end

app_group = proj.main_group.children.find { |g| g.respond_to?(:path) && g.path == 'PunchTime' } ||
            proj.main_group['PunchTime']
# The template's PunchTime group has no path, so its file refs carry "PunchTime/…".
prefix = app_group.path.nil? ? 'PunchTime/' : ''
%w[RCTPunchBridge.mm PunchWidgetReloader.swift PunchTime.entitlements].each do |f|
  existing = app_group.files.find { |r| [f, prefix + f].include?(r.path) }
  if existing
    existing.path = prefix + f
    next
  end
  ref = app_group.new_file(prefix + f)
  app.add_file_references([ref]) unless f.end_with?('.entitlements')
end

# ── Widget extension target ──────────────────────────────────────────────────
ext = proj.targets.find { |t| t.name == EXT_NAME }
unless ext
  ext = proj.new_target(:app_extension, EXT_NAME, :ios, '17.0', nil, :swift)
  group = proj.main_group.new_group('PunchWidgets', 'PunchWidgets')
  srcs = %w[PunchWidgetsBundle.swift SharedStore.swift Intents.swift Provider.swift Views.swift]
  ext.add_file_references(srcs.map { |f| group.new_file(f) })
  group.new_file('Info.plist')
  group.new_file('PunchWidgets.entitlements')

  # Embed the .appex in the app, before the CocoaPods script phases (avoids build cycles).
  embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
  embed.dst_subfolder_spec = '13' # PlugIns
  bf = embed.add_file_reference(ext.product_reference, true)
  bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
  app.build_phases.delete(embed)
  resources_idx = app.build_phases.index { |p| p.is_a?(Xcodeproj::Project::Object::PBXResourcesBuildPhase) }
  app.build_phases.insert(resources_idx + 1, embed)

  app.add_dependency(ext)
end

ext.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = "#{APP_ID}.PunchWidgets"
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['INFOPLIST_FILE'] = 'PunchWidgets/Info.plist'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['CODE_SIGN_ENTITLEMENTS'] = 'PunchWidgets/PunchWidgets.entitlements'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['SWIFT_VERSION'] = '5.0'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '17.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  # Versions are owned by scripts/sync_version.js (npm version).
  s['MARKETING_VERSION'] ||= '1.0'
  s['CURRENT_PROJECT_VERSION'] ||= '1'
  s['SKIP_INSTALL'] = 'YES'
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  # Copy the app's signing team if one is set.
  team = app.build_configurations.find { |ac| ac.name == c.name }&.build_settings&.dig('DEVELOPMENT_TEAM')
  s['DEVELOPMENT_TEAM'] = team if team
end

# ── Swift sources added after the first setup (idempotent) ───────────────────
# Extension-only files, and files compiled into BOTH the app and the extension
# (the app punches from home-screen quick actions and schedules reminders too).
widgets_group = proj.main_group.children.find { |g| g.respond_to?(:path) && g.path == 'PunchWidgets' }
add_src = lambda do |name, targets|
  ref = widgets_group.files.find { |r| r.path == name } || widgets_group.new_file(name)
  targets.each do |t|
    t.add_file_references([ref]) unless t.source_build_phase.files_references.include?(ref)
  end
end
add_src.call('Controls.swift', [ext])
add_src.call('Reminders.swift', [ext, app])
add_src.call('SharedStore.swift', [ext, app])
# Phase 3: Live Activity. The punch intents are LiveActivityIntents, which iOS runs in the
# app's process, so Intents.swift is compiled into the app too.
add_src.call('LiveCountdown.swift', [ext, app])
add_src.call('LiveActivityView.swift', [ext])
add_src.call('Intents.swift', [ext, app])

proj.save
puts "✓ #{EXT_NAME} configured (app: #{APP_ID}, widget: #{APP_ID}.PunchWidgets)"
