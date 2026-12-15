const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

const PROGUARD_MARKER = '# ShopEasy Android Release R8 Fix (WorkManager / Room / react-native-maps)';

const EXTRA_PROGUARD_RULES = `
${PROGUARD_MARKER}
# Prevent R8 full-mode from stripping reflective no-arg constructors used by WorkManager & Room (pulled in by react-native-maps)
-keep class * extends androidx.room.RoomDatabase {
    public <init>();
    <init>();
}
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class androidx.work.WorkManagerInitializer { *; }
-keep class androidx.work.OverwritingInputMerger { *; }
-keep class androidx.work.impl.background.** { *; }
-keep class * extends androidx.work.Worker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.InputMerger {
    public <init>();
    <init>();
}
-keep class * extends androidx.startup.Initializer {
    public <init>();
    <init>();
}

# Keep react-native-maps Fabric / TurboModule / Google Play Services Maps classes intact under R8
-keep class com.rnmaps.** { *; }
-keep class com.facebook.fbreact.specs.NativeAirMapsModuleSpec { *; }
-keep class com.google.android.gms.maps.** { *; }
-dontwarn com.google.android.gms.maps.**
-dontwarn com.rnmaps.**
`;

function withAndroidReleaseFix(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const proguardPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'proguard-rules.pro'
      );

      if (fs.existsSync(proguardPath)) {
        const existing = fs.readFileSync(proguardPath, 'utf8');
        if (!existing.includes(PROGUARD_MARKER)) {
          fs.writeFileSync(proguardPath, `${existing}\n${EXTRA_PROGUARD_RULES}`, 'utf8');
        }
      } else {
        fs.mkdirSync(path.dirname(proguardPath), { recursive: true });
        fs.writeFileSync(proguardPath, EXTRA_PROGUARD_RULES, 'utf8');
      }

      return modConfig;
    },
  ]);
}

module.exports = withAndroidReleaseFix;
