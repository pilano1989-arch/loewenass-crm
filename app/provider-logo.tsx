"use client";

import Image from "next/image";

const providerLogos: Record<string, string> = {
  allianz: "https://www.gdv.de/resource/blob/45880/4e29aa1f31c0893158e9f3ff107c0512/allianz-deutschland-ag-data.jpg",
  "alte leipziger": "https://www.gdv.de/resource/blob/45934/3ed24d7da819c22cf899865f4bdaaf39/alte-leipziger-lebensversicherung-auf-gegenseitigkeit-data.jpg",
  aok: "https://www.krankenkassen.de/download/krankenkassen-logo/242/AOK_Logo_Fremd_Rheinland_Hamburg_Vert_Gruen_RGB.svg",
  arag: "https://www.gdv.de/resource/blob/45924/3b616c34dab25b78ed3d5dfd222e205b/arag-allgemeine-versicherungs-aktiengesellschaft-data.jpg",
  axa: "https://www.gdv.de/resource/blob/45872/b79260556097673fc3a4462f4e6c5706/axa-konzern-ag-data.png",
  baloise: "https://www.gdv.de/resource/blob/46354/a4b7ea506a8b31be632d8c9af3f45dbf/baloise-lebensversicherung-aktiengesellschaft-deutschland-data.jpg",
  barmenia: "https://www.gdv.de/resource/blob/46358/f23784bc00d611da20fe282acb01e46a/barmenia-allgemeine-versicherungs-ag-data.jpg",
  barmeniagothaer: "https://www.gdv.de/resource/blob/198740/ed7948df4926641cd60e2a6c6a61f72b/barmeniagothaer-ag-data.jpg",
  barmer: "https://www.krankenkassen.de/download/krankenkassen-logo/250/BARMER_Standard-Logo_screen_gruen_pos_RGB.svg",
  bayerische: "/provider-logos/bayerische-official.svg",
  "canada life": "https://www.gdv.de/resource/blob/46164/1730bdde3401b4988ab75c95f9bfe1eb/canada-life-assurance-europe-plc-niederlassung-fuer-deutschland-data.jpg",
  condor: "https://www.gdv.de/resource/blob/46170/f0751e42f48e41e8021ebbfa5d3f321b/condor-lebensversicherungs-aktiengesellschaft-data.png",
  continentale: "https://www.gdv.de/resource/blob/46160/6ac43625e661afbc65ba3da7338dcf0f/continentale-lebensversicherung-ag-data.png",
  cosmosdirekt: "https://www.gdv.de/resource/blob/46136/eaff4cf77751750f6939380438ad4335/cosmos-lebensversicherungs-aktiengesellschaft-data.jpg",
  "dak-gesundheit": "https://www.krankenkassen.de/download/krankenkassen-logo/251/DAK%20Ges_Logo_4c.svg",
  debeka: "https://www.gdv.de/resource/blob/46208/c96e945db1f00688e693a66640ff1603/debeka-lebensversicherungsverein-a-g-sitz-koblenz-am-rhein-data.jpg",
  dkv: "https://www.gdv.de/resource/blob/46236/fa2fbf0a4e7eb3848f4d6803f62f0924/dkv-deutsche-krankenversicherung-aktiengesellschaft-data.png",
  ergo: "https://www.gdv.de/resource/blob/46300/309838e83a6865f5a3151b1f29b38fe6/ergo-group-ag-data.jpg",
  generali: "https://www.gdv.de/resource/blob/45758/9b086a29377b301b44b313d29d84c5f8/generali-deutschland-ag-data.png",
  gothaer: "https://www.gdv.de/resource/blob/45754/cc4456909302bc24184562fa0ad9c1e3/gothaer-lebensversicherung-ag-data.jpg",
  hallesche: "https://www.gdv.de/resource/blob/46026/b6f296efec298aa3b62d5565a5fd1435/hallesche-krankenversicherung-auf-gegenseitigkeit-data.jpg",
  hansemerkur: "https://www.gdv.de/resource/blob/46052/43d5d27c4a9b23368890d64f642ce73a/hansemerkur-lebensversicherung-ag-data.jpg",
  hdi: "https://www.gdv.de/resource/blob/49594/aa01f880264648e2075b6aa818a48ff5/hdi-deutschland-ag-data.jpg",
  hek: "https://www.krankenkassen.de/download/krankenkassen-logo/254/HEK-Logo-2020_4c.svg",
  hkk: "https://www.krankenkassen.de/download/krankenkassen-logo/261/hkk.svg",
  "huk-coburg": "https://www.gdv.de/resource/blob/46080/9f3872b0090394875897de8b78b704ff/huk-coburg-allgemeine-versicherung-ag-data.jpg",
  ideal: "https://www.gdv.de/resource/blob/45678/d5cf2d3198430d2b03c33a92eb8edae7/ideal-lebensversicherung-a-g--data.png",
  "ikk classic": "https://www.krankenkassen.de/download/krankenkassen-logo/283/IKKclassicLogo.svg",
  inter: "https://www.gdv.de/resource/blob/45672/6fa0a200806995c9bfeceaa95479e0fe/inter-lebensversicherung-ag-data.jpg",
  janitos: "https://www.gdv.de/resource/blob/46128/85000c36b2c2105bac507d8edcd351a1/janitos-versicherung-aktiengesellschaft-data.png",
  kkh: "https://www.krankenkassen.de/download/krankenkassen-logo/257/KKH_Logo_Wortmarke_dunkelblau_RGB.svg",
  "lv 1871": "https://www.gdv.de/resource/blob/46388/74181f0bf717574550d6e296a636859a/lebensversicherung-von-1871-a-g-muenchen-data.png",
  mecklenburgische: "https://www.gdv.de/resource/blob/46112/9e0e4df19f809b15d2905efa43eaf94c/mecklenburgische-lebensversicherungs-aktiengesellschaft-data.png",
  "münchener verein": "https://www.gdv.de/resource/blob/46096/56f0f5e4df0cfa01e0c07e152ef31e57/muenchener-verein-lebensversicherung-ag-data.jpg",
  nürnberger: "https://www.gdv.de/resource/blob/45712/1ed40c3e47997ac7d94e1ee437f99f2a/nuernberger-lebensversicherung-ag-data.jpg",
  "r+v": "https://www.gdv.de/resource/blob/45642/3ce3742cdd6c03c7afde5f8b3b4a3c13/r-v-lebensversicherung-ag-data.jpg",
  "rhion.digital": "https://www.gdv.de/resource/blob/45640/2208c739c3f561abeea6a6471ba3a7e1/rhion-versicherung-ag-data.jpg",
  roland: "https://www.gdv.de/resource/blob/45650/af271213e65feed659883ff7d959429f/roland-rechtsschutz-versicherungs-ag-data.png",
  sbk: "https://www.krankenkassen.de/download/krankenkassen-logo/222/SBK_Logo_pur.svg",
  "signal iduna": "https://www.gdv.de/resource/blob/82802/971644df575e24ceb5a3e0a40069161e/signal-iduna-lebensversicherung-ag-data.jpg",
  stuttgarter: "https://www.gdv.de/resource/blob/45788/5dcd19c18dcad0db61deabf7a0538658/stuttgarter-lebensversicherung-a-g--data.jpg",
  "swiss life": "https://www.gdv.de/resource/blob/182142/b980c88b00b848e7bbd34ce76f8ad64c/swiss-life-lebensversicherung-se-data.jpg",
  "techniker krankenkasse": "https://www.krankenkassen.de/download/krankenkassen-logo/258/TK_logo.svg",
  universa: "https://www.gdv.de/resource/blob/45652/a18b9f844e94f7e04d5c3e5b5860ce74/universa-lebensversicherung-a-g--data.png",
  vhv: "https://www.gdv.de/resource/blob/46276/6677d49354795ed1f987216b6ba9542a/vhv-allgemeine-versicherung-ag-data.png",
  "volkswohl bund": "https://www.gdv.de/resource/blob/46268/d761659b950197f0b62c0e6795d223ce/volkswohl-bund-lebensversicherung-a-g--data.png",
  württembergische: "https://www.gdv.de/resource/blob/46468/3cdca5b68d5d34d990888560caff599d/wuerttembergische-lebensversicherung-ag-data.jpg",
  zurich: "https://www.gdv.de/resource/blob/45764/8d9dd53dde7bab27f379ec508ad98fac/zurich-deutscher-herold-lebensversicherung-aktiengesellschaft-data.png",
};

export function ProviderLogo({ provider, className = "size-12" }: { provider: string; className?: string }) {
  const normalized = provider.trim().toLocaleLowerCase("de");
  const src = providerLogos[normalized];
  const darkLogoTile = normalized === "bayerische";

  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-xl border border-[#dce5ea] p-1.5 shadow-sm ${darkLogoTile ? "bg-[#092e5d]" : "bg-white"} ${className}`}
      title={provider}
    >
      {src ? (
        <Image unoptimized src={src} width={128} height={128} alt={`${provider} Logo`} className="size-full object-contain" />
      ) : (
        <span aria-label={provider} className="grid size-full place-items-center rounded-lg bg-[#eef3f9] px-1 text-center text-[11px] font-black leading-none text-[#2c4b73]">
          {providerInitials(provider)}
        </span>
      )}
    </span>
  );
}

function providerInitials(provider: string) {
  const words = provider
    .replace(/\([^)]*\)/g, " ")
    .split(/[\s/+.&-]+/)
    .filter(Boolean);
  return words.slice(0, 3).map((word) => word[0]?.toUpperCase()).join("") || "LA";
}
