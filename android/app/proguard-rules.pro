# The page calls these methods by name (window.OpenKeysAndroid).
-keepclassmembers class uk.mcnl.openkeys.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
