/**
 * Template-driven EN/HI copy for Saar MVP.
 * Avoids calling Sarvam for onboarding, status flows, and first reflection questions.
 */

export const TEMPLATES = {
  en: {
    appName: "Saar",
    tagline: "Finish the books you buy, gently.",
    onboarding: {
      barrierTitle: "What makes reading hard for you?",
      barriers: [
        { id: "focus", label: "Losing focus" },
        { id: "eye_strain", label: "Eye strain" },
        { id: "time", label: "Not enough time" },
        { id: "sleepiness", label: "Feeling sleepy" },
      ],
      dailyMinutesLabel: "How many minutes a day feels realistic?",
      submit: "Show my 3 picks",
    },
    statuses: [
      { id: "reading", label: "Currently reading" },
      { id: "paused", label: "Paused" },
      { id: "completed", label: "Completed" },
      { id: "abandoned", label: "Abandoned" },
    ],
    abandonReasons: [
      "Too slow or dense",
      "Lost interest in the topic",
      "Not the right time right now",
      "Too hard to follow",
    ],
    firstReflection: "What part stayed with you the most — like chatting with a friend about a show?",
  },
  hi: {
    appName: "सार",
    tagline: "जो किताबें खरीदते हैं, उन्हें धीरे-धीरे पूरा करें।",
    onboarding: {
      barrierTitle: "पढ़ने में सबसे ज़्यादा क्या मुश्किल होता है?",
      barriers: [
        { id: "focus", label: "ध्यान भटकना" },
        { id: "eye_strain", label: "आँखों में थकान" },
        { id: "time", label: "समय की कमी" },
        { id: "sleepiness", label: "नींद आना" },
      ],
      dailyMinutesLabel: "रोज़ कितने मिनट पढ़ना आसान लगेगा?",
      submit: "मेरी 3 किताबें दिखाएँ",
    },
    statuses: [
      { id: "reading", label: "अभी पढ़ रहा/रही हूँ" },
      { id: "paused", label: "रोकी हुई" },
      { id: "completed", label: "पूरी हो गई" },
      { id: "abandoned", label: "छोड़ दी" },
    ],
    abandonReasons: [
      "बहुत धीमी या भारी लगी",
      "विषय में रुचि नहीं रही",
      "अभी सही समय नहीं है",
      "समझने में मुश्किल लगी",
    ],
    firstReflection: "इस हिस्से में सबसे अच्छा क्या लगा — जैसे किसी दोस्त से अपने पसंदीदा शो की बात करते हैं?",
  },
};
