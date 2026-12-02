#!/usr/bin/env node
/**
 * Copies package.json's version into the iOS project (MARKETING_VERSION) and sets
 * CURRENT_PROJECT_VERSION to the same number Android uses as versionCode.
 * Runs automatically from `npm version <patch|minor|major>`; Android reads package.json itself.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));
const [major, minor, patch] = version.split('.').map(Number);
const build = major * 10000 + minor * 100 + patch;

const pbx = path.join(root, 'ios/PunchTime.xcodeproj/project.pbxproj');
const src = fs.readFileSync(pbx, 'utf8')
  .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
  .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`);
fs.writeFileSync(pbx, src);
console.log(`iOS version set to ${version} (${build})`);
