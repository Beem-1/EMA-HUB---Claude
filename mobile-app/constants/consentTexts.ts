// Built-in fallback texts for the consent screen, used only where a study has
// not set its own (studies.participant_texts, edited in the dashboard under
// Protocols → your study → Participant texts). Keyed by clinic code; DEFAULT
// applies to every other code.
export const CONSENT_TEXTS: Record<string, Record<string, any>> = {
  DEFAULT: {
    FI: {
      title: 'Tutkimukseen osallistuminen\nTietoon perustuva suostumus',
      body: 'Tutkimus ei ole vielä lisännyt suostumustekstiään. Älä hyväksy ennen kuin olet saanut tutkimuksen suostumustekstin ja tietosuojailmoituksen.',
      privacyButton: 'Lue tietosuojailmoitus',
      acceptButton: 'Hyväksyn',
      cancelButton: 'Peruuta',
    },
    EN: {
      title: 'Taking part in the study\nInformed consent',
      body: 'This study has not added its consent text yet. Do not accept until you have received the study\'s consent text and privacy notice.',
      privacyButton: 'Read the privacy notice',
      acceptButton: 'I accept',
      cancelButton: 'Cancel',
    },
  },
};
