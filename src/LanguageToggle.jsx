import { Languages } from 'lucide-react'

// Shows the name of the other language, written in that language
function LanguageToggle({ language, onChange }) {
  const isUrdu = language === 'ur'

  return (
    <button
      type="button"
      className="theme-toggle language-toggle"
      lang={isUrdu ? 'en' : 'ur'}
      title={isUrdu ? 'Switch to English' : 'اردو میں دیکھیں'}
      onClick={() => onChange(isUrdu ? 'en' : 'ur')}
    >
      <Languages aria-hidden="true" />
      {isUrdu ? 'English' : 'اردو'}
    </button>
  )
}

export default LanguageToggle
