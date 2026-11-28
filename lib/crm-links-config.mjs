// Server-only link directory. Keep shared folder URLs out of public client assets.
// The Linktree stays a single temporary collection link until Alex replaces it.
export const CRM_LINK_GROUPS = [
  {
    id: 'portals',
    title: 'Portale',
    links: [
      { id: 'vo', title: 'VO-Portal', description: 'Barmenia · Vertriebsorganisation', href: 'https://vo.barmenia.de/landingPage/' },
      { id: 'alpha', title: 'Alpha Energie', description: 'Profina · Energieportal', href: 'https://vp-profina.de/' },
      { id: 'profina-cloud', title: 'Profina Cloud', description: 'Unterlagen und Dateien der Profina', href: 'https://cloud.pro-fina.de/apps/files/files/404?dir=/Profina' },
      { id: 'wk-cloud', title: 'Cloud Wohlstandskollektiv', description: 'Gemeinsame Unterlagen und Dateien', href: 'https://os5.mycloud.com/public/5fe7b234-c1ed-4908-94f6-9586e1eb81ec/folders/hiundgta55mw2gahi3rhmk7w' },
    ],
  },
  {
    id: 'qualification',
    title: 'Qualifikation',
    links: [
      { id: 'lernwelt', title: 'Barmenia Lernwelt', description: 'Ausbildung und Weiterbildung', href: 'https://lernwelt-barmenia.de/ui/login' },
    ],
  },
  {
    id: 'collections',
    title: 'Ausarbeitung & Beratung',
    links: [
      { id: 'wk-linktree', title: 'Linktree Wohlstandskollektiv', description: 'Die gemeinsame Linksammlung', href: 'https://linktr.ee/Wohlstandskollektiv_Consulting' },
    ],
  },
];
