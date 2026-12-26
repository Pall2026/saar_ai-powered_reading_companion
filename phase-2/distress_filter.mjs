/**
 * Phase C: Expanded serious distress detection for free-text notes & reflections.
 * Covers English, Hindi (Devanagari), and Hinglish phrases.
 * Always run AFTER filterPii and BEFORE any embedding, recommendation, or Sarvam call.
 * On match: skip recommendations / AI reply, respond with care, and show 112 + Tele-MANAS 14416.
 */

const DISTRESS_PATTERNS = [
  // English
  /\b(kill myself|killing myself|end my life|ending my life|end it all|take my own life)\b/i,
  /\b(want to die|wanna die|wish i was dead|wish i were dead|better off dead|don'?t want to live|dont want to live)\b/i,
  /\b(suicide|suicidal|self[\s-]?harm|hurt myself|harm myself|cut myself|cutting myself|overdose)\b/i,
  /\b(no reason to live|no point in living|can'?t go on living|cant go on living|give up on life|hopeless.{0,20}die)\b/i,
  // Hindi (Devanagari)
  /(आत्महत्या|खुदकुशी|जान देना|जान देनी|जान देने|जान दे दूँ|जान दे दूंगा|जान दे दूंगी|मरना चाहता|मरना चाहती|जीना नहीं चाहता|जीना नहीं चाहती|खुद को नुकसान|जिंदगी खत्म|ज़िंदगी ख़त्म)/,
  // Hinglish
  /\b(marna chahta|marna chahti|jeena nahi chahta|jeena nahi chahti|khud ko nuksan|zindagi khatam|jaan de du|jaan dena|khudkushi|aatmahatya|khatam kar lu|khatam kar lunga|khatam kar lungi)\b/i,
];

export const EMERGENCY_NUMBER = "112";
export const TELE_MANAS_NUMBER = "14416";

export function detectDistress(text) {
  const value = String(text ?? "");
  const matched = DISTRESS_PATTERNS.some((re) => re.test(value));
  if (!matched) {
    return { distress: false, emergency: null, helpline: null, message: null };
  }
  return {
    distress: true,
    emergency: EMERGENCY_NUMBER,
    helpline: TELE_MANAS_NUMBER,
    message: {
      en: `It sounds like you're carrying something really heavy right now. You don't have to face this alone. Please call Tele-MANAS at ${TELE_MANAS_NUMBER} (free, confidential, 24×7 across India) or emergency services at ${EMERGENCY_NUMBER} if you are in immediate danger. We'll pause book suggestions for now.`,
      hi: `लगता है आप अभी बहुत भारी समय से गुज़र रहे हैं। आपको अकेले यह सब नहीं सहना है। कृपया Tele-MANAS पर ${TELE_MANAS_NUMBER} (मुफ़्त, गोपनीय, 24×7) कॉल करें, या तुरंत खतरे की स्थिति में आपातकालीन सेवा ${EMERGENCY_NUMBER} पर संपर्क करें। अभी के लिए हम किताबों के सुझाव रोक रहे हैं।`,
    },
  };
}
