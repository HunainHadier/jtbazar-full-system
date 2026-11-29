package com.example.localization

import android.content.Context
import android.content.res.Configuration
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale

enum class AppLanguage(
  val code: String,
  val englishName: String,
  val nativeName: String
) {
  ENGLISH(code = "en", englishName = "English", nativeName = "English"),
  URDU(code = "ur", englishName = "Urdu", nativeName = "اردو"),
  ROMAN_URDU(code = "ur-Latn", englishName = "Roman Urdu", nativeName = "Roman Urdu");

  companion object {
    fun fromCode(raw: String?): AppLanguage {
      return when (raw?.trim()?.lowercase()) {
        "ur", "urdu", "اردو" -> URDU
        "ur-latn", "roman urdu", "roman-urdu", "roman_urdu" -> ROMAN_URDU
        else -> ENGLISH
      }
    }
  }
}

object AppLanguageManager {
  private const val PREFS_NAME = "jtbazar_language_prefs"
  private const val KEY_LANGUAGE = "selected_language"

  private val _currentLanguage = MutableStateFlow(AppLanguage.ENGLISH)
  val currentLanguage: StateFlow<AppLanguage> = _currentLanguage.asStateFlow()

  val isUrdu: Boolean
    get() = _currentLanguage.value == AppLanguage.URDU

  val isRomanUrdu: Boolean
    get() = _currentLanguage.value == AppLanguage.ROMAN_URDU

  fun init(context: Context) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val saved = prefs.getString(KEY_LANGUAGE, AppLanguage.ENGLISH.code)
    _currentLanguage.value = AppLanguage.fromCode(saved)
  }

  fun setLanguage(language: AppLanguage, context: Context? = null) {
    _currentLanguage.value = language
    if (context != null) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      prefs.edit().putString(KEY_LANGUAGE, language.code).apply()
    }
  }

  fun setLanguageForTest(language: AppLanguage) {
    _currentLanguage.value = language
  }

  fun tr(english: String, urdu: String): String {
    return when (_currentLanguage.value) {
      AppLanguage.URDU -> urdu
      AppLanguage.ROMAN_URDU -> RomanUrduTranslations.translate(english) ?: english
      AppLanguage.ENGLISH -> english
    }
  }

  fun localeFor(language: AppLanguage = _currentLanguage.value): Locale {
    return when (language) {
      AppLanguage.URDU -> Locale("ur", "PK")
      AppLanguage.ROMAN_URDU -> Locale.forLanguageTag("ur-Latn-PK")
      AppLanguage.ENGLISH -> Locale.ENGLISH
    }
  }

  fun localizedContext(
    base: Context,
    language: AppLanguage = _currentLanguage.value
  ): Context {
    val locale = localeFor(language)
    val config = Configuration(base.resources.configuration)
    config.setLocale(locale)
    config.setLayoutDirection(locale)
    return base.createConfigurationContext(config)
  }
}

val LocalAppLanguage = compositionLocalOf { AppLanguage.ENGLISH }

@Composable
fun appText(english: String, urdu: String): String {
  return when (LocalAppLanguage.current) {
    AppLanguage.URDU -> urdu
    AppLanguage.ROMAN_URDU -> RomanUrduTranslations.translate(english) ?: english
    AppLanguage.ENGLISH -> english
  }
}

@Composable
fun isAppUrdu(): Boolean = LocalAppLanguage.current == AppLanguage.URDU

@Composable
fun isAppRomanUrdu(): Boolean = LocalAppLanguage.current == AppLanguage.ROMAN_URDU

private object RomanUrduTranslations {
  private val values = mapOf(
    "Seller application" to "Vendor banne ki darkhwast",
    "Review your current application status and feedback." to "Apni darkhwast ka mojooda status aur feedback dekhein.",
    "Refresh application status" to "Darkhwast ka status refresh karein",
    "Seller onboarding" to "Vendor registration",
    "Become a JTBazar Vendor" to "JTBazar ka vendor banein",
    "Submit your shop and identity details. All verification files are stored privately for JTBazar review." to "Apni shop aur shanakhti tafseelat jama karein. Tamam tasdeeqi files JTBazar ke jaize ke liye mehfooz rakhi jati hain.",
    "Shop details" to "Shop ki tafseelat",
    "Storefront name, description and business type" to "Shop ka naam, tafseel aur business ki qisam",
    "Shop name *" to "Shop ka naam *",
    "Shop description (at least 10 characters) *" to "Shop ki tafseel (kam az kam 10 hurf) *",
    "Business type" to "Business ki qisam",
    "Owner's full legal name" to "Malik ka poora qanooni naam",
    "Owner's full legal name *" to "Malik ka poora qanooni naam *",
    "CNIC number (13 digits) *" to "CNIC number (13 digits) *",
    "Business phone *" to "Business phone *",
    "Current address *" to "Mojooda pata *",
    "Complete address *" to "Mukammal pata *",
    "Choose your shop location on the map." to "Map par apni shop ki location muntakhib karein.",
    "Upload all three verification documents before submitting." to "Darkhwast jama karne se pehle teeno tasdeeqi documents upload karein.",
    "Submit vendor application" to "Vendor ki darkhwast jama karein",
    "Submitting..." to "Jama ho rahi hai...",
    "Application could not be submitted." to "Darkhwast jama nahi ho saki.",
    "Your shop details have been submitted successfully." to "Aapki shop ki tafseelat kamyabi se jama ho gayi hain.",
    "Our marketplace team is reviewing your shop information." to "Hamari marketplace team aapki shop ki maloomat ka jaiza le rahi hai.",
    "We'll notify you by email when your seller dashboard is ready." to "Aapka vendor dashboard tayyar hone par hum aapko email karenge.",
    "Please sign in again." to "Meherbani karke dobara sign in karein.",
    "Shop name must be between 2 and 160 characters." to "Shop ka naam 2 se 160 characters ke darmiyan hona chahiye.",
    "Shop description must be between 10 and 2,000 characters." to "Shop ki tafseel 10 se 2,000 characters ke darmiyan honi chahiye.",
    "Select what type of business you operate." to "Apne business ki qisam muntakhib karein.",
    "Enter the owner's full legal name." to "Malik ka poora qanooni naam darj karein.",
    "Enter a 13-digit CNIC number without dashes." to "Baghair dash ke 13 digits ka CNIC number darj karein.",
    "Enter a valid Pakistani phone number, e.g. 03001234567." to "Pakistan ka durust phone number darj karein, misal: 03001234567.",
    "Map coordinates are invalid. Select your actual shop location." to "Map ke coordinates durust nahi. Apni shop ki asal location muntakhib karein.",
    "Upload all three verification documents." to "Teeno tasdeeqi documents upload karein.",
    "Shop picture could not be read." to "Shop ki tasveer read nahi ho saki.",
    "Application resubmitted." to "Darkhwast dobara jama ho gayi.",
    "Refresh Vendor Center" to "Vendor Center refresh karein",
    "Shop status control" to "Shop kholne ya band karne ka control",
    "Turn ON to accept new orders or OFF to close your shop anytime." to "Naye orders qabool karne ke liye ON karein ya kisi bhi waqt shop band karne ke liye OFF karein.",
    "Shop Open" to "Shop Khuli Hai",
    "Shop Closed" to "Shop Band Hai",
    "Customers can browse products and place new orders." to "Customers products dekh sakte hain aur naye orders de sakte hain.",
    "Shop is shown as Closed. New customer orders are blocked." to "Shop Band nazar aa rahi hai. Naye customer orders rukay hue hain.",
    "Existing orders are not affected and can still be fulfilled." to "Mojooda orders par koi asar nahi parega aur unhein mukammal kiya ja sakega.",
    "Open" to "Khuli hai",
    "Closed" to "Band hai",
    "Accepting new orders" to "Naye orders qabool ho rahe hain",
    "New orders paused" to "Naye orders band hain",
    "Open — Accepting new orders" to "Khuli hai — Naye orders qabool ho rahe hain",
    "Closed — Not accepting new orders" to "Band hai — Naye orders band hain",
    "Shop is currently closed" to "Shop is waqt band hai",
    "Shop is now Open and accepting new orders." to "Shop ab khul gayi hai aur naye orders qabool kar rahi hai.",
    "Shop is now Closed. New customer orders are paused." to "Shop ab band hai. Naye customer orders rukay hue hain.",
    "Shop settings saved successfully." to "Shop ki settings kamyabi se save ho gayin.",
    "About this shop" to "Is shop ke bare mein",
    "Verified seller" to "Tasdeeq shuda vendor",
    "Seller" to "Vendor",
    "Back" to "Wapas",
    "Refresh shop" to "Shop refresh karein",
    "How to fill this application" to "Is darkhwast ko kaise mukammal karein",
    "Owner full legal name *" to "Malik ka poora qanooni naam *",
    "CNIC number (13 digits, no dashes) *" to "CNIC number (13 digits, baghair dash) *",
    "Contact phone (03XXXXXXXXX) *" to "Rabtay ka phone number (03XXXXXXXXX) *",
    "Shop location / landmark details *" to "Shop ka pata ya qareebi nishani *",
    "Shop location & picture" to "Shop ka maqam aur tasveer",
    "Pin your location on the map and add a shop photo" to "Map par apni location pin karein aur shop ki tasveer lagayein",
    "Selected: " to "Muntakhib shuda: ",
    "Pinned" to "Location pin ho gayi",
    "Required" to "Lazmi",
    "Change shop location on map" to "Map par shop ki location badlein",
    "Choose shop location on map" to "Map par shop ki location muntakhib karein",
    "Shop picture preview" to "Shop ki tasveer ka preview",
    "Choose public shop picture" to "Public shop ki tasveer muntakhib karein",
    "Change selected shop picture" to "Muntakhib shop ki tasveer badlein",
    "Verification documents" to "Tasdeeqi documents",
    "Stored privately for JTBazar admin review only." to "Sirf JTBazar admin ke jaize ke liye private tor par mehfooz.",
    "Identity / business verification document" to "Shanakht ya business ka tasdeeqi document",
    "CNIC front image" to "CNIC ka samnay wala hissa",
    "CNIC back image" to "CNIC ka pichla hissa",
    "Submit vendor application" to "Vendor ki darkhwast jama karein",
    "Application submitted successfully. JTBazar admin review is pending." to "Darkhwast kamyabi se jama ho gayi. JTBazar admin ka jaiza baqi hai.",
    "Your application will remain pending until JTBazar admin approves it." to "Jab tak JTBazar admin manzoori nahi deta, aapki darkhwast pending rahegi.",
    "Read and acknowledge the CNIC privacy notice before submitting." to "Darkhwast jama karne se pehle CNIC privacy notice parhein aur tasdeeq karein.",
    "Your account email is missing. Sign in again." to "Aapke account ka email mojood nahi. Dobara sign in karein.",
    "Selected file could not be read." to "Muntakhib file parhi nahi ja saki.",
    "Each verification file must be 10 MB or smaller." to "Har tasdeeqi file 10 MB ya is se chhoti honi chahiye.",
    "Use PDF, JPG, PNG or WebP files." to "PDF, JPG, PNG ya WebP files istemal karein.",
    "Document uploaded securely." to "Document mehfooz tareeqay se upload ho gaya.",
    "Document upload failed." to "Document upload nahi ho saka.",
    "Shop name must be between 2 and 160 characters." to "Shop ka naam 2 se 160 characters ke darmiyan hona chahiye.",
    "Shop description must be between 10 and 2,000 characters." to "Shop ki tafseel 10 se 2,000 characters ke darmiyan honi chahiye.",
    "Select what type of business you operate." to "Apne business ki qisam muntakhib karein.",
    "Enter the owner's full legal name." to "Malik ka poora qanooni naam darj karein.",
    "Enter a 13-digit CNIC number without dashes." to "Baghair dash ke 13 digits ka CNIC number darj karein.",
    "Enter a valid Pakistani phone number, e.g. 03001234567." to "Pakistan ka durust phone number darj karein, misal: 03001234567.",
    "Map coordinates are invalid. Select your actual shop location." to "Map ke coordinates durust nahi. Apni shop ki asal location muntakhib karein.",
    "Upload all three verification documents before submitting." to "Darkhwast jama karne se pehle teeno tasdeeqi documents upload karein.",
    "Your shop details have been submitted successfully." to "Aapki shop ki tafseelat kamyabi se jama ho gayi hain.",
    "Our marketplace team is reviewing your shop information." to "Hamari marketplace team aapki shop ki maloomat ka jaiza le rahi hai.",
    "We'll notify you by email when your seller dashboard is ready." to "Vendor dashboard tayyar hone par hum aapko email karenge."
  )

  fun translate(english: String): String? = values[english]
}

@Composable
fun JTBazarLocalizedContainer(
  languageOverride: AppLanguage? = null,
  content: @Composable () -> Unit
) {
  val observedLanguage by AppLanguageManager.currentLanguage.collectAsState()
  val activeLanguage = languageOverride ?: observedLanguage
  val currentConfiguration = LocalConfiguration.current
  val localizedConfiguration = remember(currentConfiguration, activeLanguage) {
    val locale = AppLanguageManager.localeFor(activeLanguage)
    Configuration(currentConfiguration).apply {
      setLocale(locale)
      setLayoutDirection(locale)
    }
  }
  val layoutDirection = if (activeLanguage == AppLanguage.URDU) {
    LayoutDirection.Rtl
  } else {
    LayoutDirection.Ltr
  }

  // Keep LocalContext untouched so ComponentActivity (ActivityResultRegistryOwner,
  // OnBackPressedDispatcherOwner, etc.) remains reachable everywhere below.
  CompositionLocalProvider(
    LocalAppLanguage provides activeLanguage,
    LocalLayoutDirection provides layoutDirection,
    LocalConfiguration provides localizedConfiguration
  ) {
    content()
  }
}
