Pod::Spec.new do |s|
  s.name = 'HoopcheckHighlightRenderer'
  s.version = '1.0.0'
  s.summary = 'Local branded HoopCheck highlight export'
  s.description = 'Private device-only AVFoundation highlight rendering.'
  s.author = 'HoopCheck'
  s.homepage = 'https://hoopcheck.online'
  s.license = { :type => 'Proprietary' }
  s.platforms = { :ios => '15.1' }
  s.source = { :git => 'https://github.com/jacoriejay-afk/Hoopcheck.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreGraphics', 'CoreVideo', 'QuartzCore'
  s.swift_version = '5.9'
  s.source_files = '**/*.swift'
end
