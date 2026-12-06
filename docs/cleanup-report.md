# Cleanup report (mekaaninen skannaus, branch siivous/kuollut-koodi)

Lähtötila: `tsc --noEmit` läpi kaikissa kolmessa sovelluksessa. `.worktrees/` jätetty pois.

## Poistettavat (varmat)
web-dashboard, `import React` ei käytössä (TS6133):
- src/components/BrandMark/BrandMark.tsx:1
- src/components/UI/CommandPalette.tsx:3
- src/components/UI/SelectField.tsx:3
- src/components/UI/Skeleton.tsx:1
- src/components/UI/Switch.tsx:1-3

Käyttämättömät exportit (knip) – poista `export` tai koko määrittely, jos ei käytetä tiedoston sisällä:
- SurveyComposer.tsx: evaluateShowIf, type ShowIfRule
- UI/ActionMenu.tsx: MenuSeparator
- UI/CommandPalette.tsx: OPEN_COMMAND_PALETTE_EVENT
- utils/exportStudy.ts: toCsv
- utils/participantApp.ts: getParticipantAppUrl (todennäköisesti kokonaan kuollut)
- types: ButtonVariant, ButtonSize (Button.tsx), LaunchpadStep (PageHelpContext), SegmentedOption, SelectOption, MessageRow (types/ema.ts), TemplateQuestion (studyTemplates), DensityPreference, TimeFormatPreference (userSettings)

website: src/config/pricing.ts type PlanId (käyttämätön export).
mobile-app: knip ei löytänyt mitään, `--noUnusedLocals` 0 virhettä.

## Kopiot (jscpd)
Vain 14 kloonia, 303 riviä (0,99 %). Ei merkittävää toistoa → ei vaihetta "yhdistä kopiot".

## Johtopäätös
Mekaaninen kuollut koodi on vähäistä (~15 pientä kohtaa). Rivimääräsäästö tulee pääosin
koon vähentämisestä isoissa tiedostoissa (vaihe 3), ei kuolleen koodin poistosta:
SurveyComposer.tsx 2022, mobile survey/[id].tsx 1395, participants/page.tsx 1274,
mock-supabase.mjs 1215, Sidebar.module.css 1114.

## Ei kattanut
Bugeja, käyttämättömiä CSS-luokkia, kuolleita SQL-migraatioita, `.worktrees/` (git worktree list: draft, phone-fixes, pr1 – poistetaan erikseen, kun haarat on yhdistetty tai hylätty).
