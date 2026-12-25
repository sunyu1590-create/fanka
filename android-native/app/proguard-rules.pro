-keep class androidx.security.crypto.** { *; }
-keep class com.heika.nativeapp.data.** { *; }
-keep class com.heika.nativeapp.db.** { *; }
-keep class com.heika.nativeapp.auth.** { *; }
-keep class com.heika.nativeapp.BuildConfig { *; }
-keep class com.heika.nativeapp.core.data.BuildConfig { *; }

# Keep Kotlin metadata / attributes required by Hilt, Retrofit, Room, Compose reflection
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions

# Retrofit & OkHttp
-keepattributes RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations
-keepclassmembers,allowshrinking,allowobfuscation interface * {
    @retrofit2.http.* <methods>;
}
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn javax.annotation.**
-dontwarn java.lang.instrument.**
-dontwarn sun.misc.**

# Room entities / DAOs / generated impl
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep @androidx.room.Entity class * { *; }
-keep @androidx.room.Dao interface * { *; }

# Dagger / Hilt entry points & ViewModels
-keep class * extends androidx.lifecycle.ViewModel { <init>(...); }
-keep class dagger.hilt.** { *; }
-keep class javax.inject.** { *; }
-keep @dagger.hilt.internal.GeneratedEntryPoint interface * { *; }

# Media3 / ExoPlayer & Coil3
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**
-keep class coil3.** { *; }
-dontwarn coil3.**

# Haze & runtime AGSL helpers
-keep class dev.chrisbanes.haze.** { *; }
-dontwarn dev.chrisbanes.haze.**

# Preserve useful stacktraces without keeping full local variable tables
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

