import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import styles from "./Enjeux.module.css";

// Page « Réglementation » : enjeux du décret tertiaire et du décret BACS, en lecture seule (aucune donnée de la base).
// Synthèse rédigée le 4 décembre 2026 à partir des textes et des guides cités en bas de page : à revérifier sur Légifrance
// avant toute décision. Aucun chiffre réglementaire n'est calculé ici.

const KEY_FIGURES: { value: string; label: string; icon: IconName }[] = [
  { value: "−40 %", label: "de consommation d'énergie finale en 2030", icon: "chart" },
  { value: "1 000 m²", label: "de surface tertiaire : seuil du décret tertiaire", icon: "building" },
  { value: "30 sept.", label: "déclaration annuelle sur OPERAT", icon: "upload" },
  { value: "70 kW", label: "de chauffage ou de climatisation : seuil BACS", icon: "sensor" },
];

type Rule = { title: string; text: string };
const TERTIAIRE: Rule[] = [
  { title: "Qui", text: "Bâtiments, parties ou ensembles de bâtiments à usage tertiaire de 1 000 m² ou plus. Propriétaires et locataires partagent l'obligation." },
  { title: "Objectif", text: "−40 % en 2030, −50 % en 2040, −60 % en 2050 par rapport à une année de référence (2010 à 2019), ou atteinte d'un seuil en kWh/m² fixé par activité." },
  { title: "Déclaration", text: "Consommations de l'année précédente déclarées chaque année sur OPERAT (ADEME) avant le 30 septembre." },
  { title: "Sanctions", text: "Mise en demeure, publication du manquement, amende administrative jusqu'à 1 500 € (personne physique) ou 7 500 € (personne morale)." },
];
const BACS: Rule[] = [
  { title: "Qui", text: "Bâtiments tertiaires dont le système de chauffage ou de climatisation, combiné ou non à la ventilation, dépasse 70 kW. Aucun seuil de surface." },
  { title: "Obligation", text: "Un système d'automatisation et de contrôle (GTB) qui suit et analyse les consommations par zone, au pas horaire, détecte les dérives et reste interopérable." },
  { title: "Échéances", text: "Plus de 290 kW : depuis le 1er janvier 2025. De 70 à 290 kW : 1er janvier 2030 (échéance reportée de 2027 en décembre 2025)." },
  { title: "Exemption", text: "Possible si une étude montre un temps de retour sur investissement supérieur à 10 ans. Inspection périodique du système." },
];

const TIMELINE: { date: string; text: string; tag: "dt" | "bacs" | "both" }[] = [
  { date: "2019", text: "Décret tertiaire (n° 2019-771), issu de la loi ELAN", tag: "dt" },
  { date: "2020", text: "Décret BACS (n° 2020-887)", tag: "bacs" },
  { date: "2023", text: "Seuil BACS abaissé de 290 à 70 kW (n° 2023-259)", tag: "bacs" },
  { date: "2025", text: "BACS obligatoire au-delà de 290 kW", tag: "bacs" },
  { date: "2030", text: "−40 % · BACS de 70 à 290 kW", tag: "both" },
  { date: "2040", text: "−50 %", tag: "dt" },
  { date: "2050", text: "−60 %", tag: "dt" },
];

const SOURCES = [
  { label: "Décret n° 2019-771 du 23 juillet 2019 (Légifrance)", href: "https://www.legifrance.gouv.fr/loda/id/LEGITEXT000038815368" },
  { label: "Guide d'application du décret BACS, janvier 2026 (ministère)", href: "https://rt-re-batiment.developpement-durable.gouv.fr/IMG/pdf/guide_bacs_janvier_2026.pdf" },
  { label: "Report de l'échéance BACS à 2030 (Banque des Territoires)", href: "https://www.banquedesterritoires.fr/batiments-tertiaires-le-calendrier-de-mise-en-oeuvre-des-systemes-dautomatisation-et-de-controle" },
  { label: "Plateforme OPERAT (ADEME)", href: "https://operat.ademe.fr" },
];

export default function Page() {
  return (
    <main className="page page-wide">
      <p className="eyebrow">Cadre réglementaire</p>
      <h1>Enjeux et réglementation</h1>
      <p className={styles.lead}>Deux textes encadrent l&apos;énergie des bâtiments tertiaires : l&apos;un fixe le résultat, l&apos;autre les moyens de piloter.</p>

      <ul className={styles.figures}>
        {KEY_FIGURES.map((f) => (
          <li key={f.value} className={styles.figure}>
            <span className={styles.figureIcon}><Icon name={f.icon} size={18} /></span>
            <span className={styles.figureValue}>{f.value}</span>
            <span className={styles.figureLabel}>{f.label}</span>
          </li>
        ))}
      </ul>

      <div className={styles.laws}>
        <Law id="tertiaire" kicker="Résultat" title="Décret tertiaire" subtitle="Éco Énergie Tertiaire · décret n° 2019-771" rules={TERTIAIRE} tone="dt"
          footer={<Link href="/conformite" className={styles.lawLink}>Vérifier la conformité de l&apos;EFA <Icon name="arrow" size={15} /></Link>} />
        <Law id="bacs" kicker="Moyens" title="Décret BACS" subtitle="Automatisation et contrôle · décret n° 2020-887 modifié" rules={BACS} tone="bacs"
          footer={<span className={styles.lawNote}>Hors périmètre du prototype : les données horaires d&apos;une GTB pourraient alimenter la collecte.</span>} />
      </div>

      <section className={styles.panel} aria-labelledby="bacs-schema">
        <div className={styles.panelHead}>
          <p className="eyebrow">Gestion technique du bâtiment</p>
          <h2 id="bacs-schema">Ce que suit un système BACS</h2>
        </div>
        <BacsDiagram />
      </section>

      <section className={styles.panel} aria-labelledby="timeline-title">
        <div className={styles.panelHead}>
          <p className="eyebrow">Calendrier</p>
          <h2 id="timeline-title">Les échéances</h2>
        </div>
        <ol className={styles.timeline}>
          {TIMELINE.map((t) => (
            <li key={t.date + t.text} className={`${styles.tick} ${styles[`tag_${t.tag}`]}`}>
              <span className={styles.tickDate}>{t.date}</span>
              <span className={styles.tickDot} aria-hidden="true" />
              <span className={styles.tickText}>{t.text}</span>
            </li>
          ))}
        </ol>
        <p className={styles.legend}>
          <span className={`${styles.key} ${styles.tag_dt}`}>Décret tertiaire</span>
          <span className={`${styles.key} ${styles.tag_bacs}`}>Décret BACS</span>
        </p>
      </section>

      <section className={styles.mira} aria-labelledby="mira-title">
        <h2 id="mira-title">Ce que fait Mira Énergie</h2>
        <ul>
          <li><Link href="/collecte"><Icon name="bolt" size={18} /> Collecter les consommations</Link></li>
          <li><Link href="/comparateur"><Icon name="calendar" size={18} /> Choisir l&apos;année de référence</Link></li>
          <li><Link href="/conformite"><Icon name="shield" size={18} /> Calculer Crelat, Cabs et le verdict</Link></li>
          <li><Link href="/export"><Icon name="upload" size={18} /> Préparer la déclaration OPERAT</Link></li>
        </ul>
      </section>

      <details className="note">
        <summary>Sources (synthèse au 4 décembre 2026)</summary>
        <ul className={styles.sources}>
          {SOURCES.map((s) => <li key={s.href}><a href={s.href} target="_blank" rel="noreferrer">{s.label}</a></li>)}
        </ul>
        <p>Synthèse simplifiée : seuls les textes publiés sur Légifrance font foi.</p>
      </details>
    </main>
  );
}

function Law({ id, kicker, title, subtitle, rules, tone, footer }: { id: string; kicker: string; title: string; subtitle: string; rules: Rule[]; tone: "dt" | "bacs"; footer: React.ReactNode }) {
  return (
    <article className={`${styles.law} ${styles[`tag_${tone}`]}`} aria-labelledby={`${id}-title`}>
      <p className={styles.kicker}>{kicker}</p>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className={styles.sub}>{subtitle}</p>
      <dl className={styles.rules}>
        {rules.map((r) => (
          <div key={r.title}>
            <dt>{r.title}</dt>
            <dd>{r.text}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.lawFoot}>{footer}</div>
    </article>
  );
}

/** Schéma : coupe d'un bâtiment, équipements, capteurs de zone, bus vers le système BACS et courbe horaire. Dessin original. */
function BacsDiagram() {
  const ink = "#2b4a44", bus = "#2a9d8f", dot = "#e0645a";
  const rooms = [0, 1, 2];
  return (
    <svg viewBox="0 0 760 330" className={styles.diagram} role="img"
      aria-label="Coupe d'un bâtiment de trois niveaux : ventilation sur le toit, éclairage à chaque étage, chauffage au rez-de-chaussée, capteurs par zone reliés par un bus au système BACS, qui trace la consommation heure par heure et signale une dérive.">
      <g fill="none" stroke={ink} strokeWidth="1.6" strokeLinejoin="round">
        {/* toit : ventilation et production */}
        <rect x="150" y="38" width="78" height="26" rx="3" />
        <circle cx="172" cy="51" r="8" /><circle cx="206" cy="51" r="8" />
        <path d="M172 45v12M166 51h12M206 45v12M200 51h12" strokeWidth="1.1" />
        <path d="M290 64l18-26h92l-18 26zM312 38l-18 26M336 38l-18 26M360 38l-18 26M384 38l-18 26" strokeWidth="1.2" />
        {/* bâtiment */}
        <rect x="120" y="64" width="340" height="236" />
        <path d="M120 128h340M120 192h340M120 256h340M290 64v192" strokeDasharray="0" />
        {rooms.map((r) => (
          <g key={r}>
            <rect x="140" y={80 + r * 64} width="40" height="26" /><rect x="196" y={80 + r * 64} width="40" height="26" />
            <rect x="330" y={80 + r * 64} width="40" height="26" /><rect x="386" y={80 + r * 64} width="40" height="26" />
            <path d={`M262 ${64 + r * 64}v8l-8 10h16l-8-10`} strokeWidth="1.2" />
          </g>
        ))}
        {/* chauffage */}
        <rect x="140" y="266" width="44" height="30" rx="3" />
        <path d="M162 290c-7-4-6-11 0-17 1 5 6 6 6 11 0 4-3 6-6 6z" strokeWidth="1.3" />
        <rect x="250" y="272" width="60" height="28" />
        {/* bus */}
        <path d={`M440 ${92} H500 V300 M440 156 H500 M440 220 H500 M184 281 H230 V300 H600`} stroke={bus} strokeWidth="2" />
        {/* boîtier BACS */}
        <rect x="560" y="246" width="96" height="70" rx="10" fill="#0f4f47" stroke="none" />
        <rect x="574" y="260" width="68" height="22" rx="4" fill="#cfeee8" stroke="none" />
        <path d="M580 278v-8M588 278v-12M596 278v-6M604 278v-10" stroke="#0f4f47" strokeWidth="2.4" />
        <circle cx="584" cy="298" r="3.5" fill="#fff" stroke="none" /><circle cx="597" cy="298" r="3.5" fill="#fff" stroke="none" /><circle cx="610" cy="298" r="3.5" fill="#7fe0d0" stroke="none" />
        {/* courbe horaire */}
        <rect x="540" y="40" width="190" height="130" rx="10" fill="#fff" />
        <path d="M556 150h160" strokeWidth="1" />
        <path d="M556 140 C575 140 580 138 590 126 S600 96 612 94 S640 96 648 92 S668 88 676 104 S690 136 712 140" stroke={bus} strokeWidth="2.2" />
        <circle cx="662" cy="89" r="9" stroke={dot} strokeWidth="1.4" />
        <path d="M608 246V176" stroke={bus} strokeWidth="1.6" strokeDasharray="3 4" />
      </g>
      {/* capteurs de zone */}
      {rooms.flatMap((r) => [<circle key={`a${r}`} cx="262" cy={100 + r * 64} r="5" fill={dot} />, <circle key={`b${r}`} cx="440" cy={92 + r * 64} r="5" fill={dot} />])}
      <circle cx="662" cy="89" r="4.5" fill={dot} />
      <g fontFamily="Segoe UI, system-ui, sans-serif" fontSize="12.5" fill={ink}>
        <text x="20" y="56" fontWeight="600">Ventilation</text><text x="20" y="72" fill="#66746f">traitement d&apos;air</text>
        <text x="20" y="150" fontWeight="600">Éclairage</text><text x="20" y="166" fill="#66746f">par zone</text>
        <text x="20" y="276" fontWeight="600">Chauffage</text><text x="20" y="292" fill="#66746f">chaufferie, PAC</text>
        <text x="296" y="30" fill="#66746f">Production sur site</text>
        <text x="556" y="62" fontWeight="600">Consommation horaire</text>
        <text x="612" y="80" fill={dot} fontWeight="600">Dérive</text>
        <text x="556" y="164" fill="#66746f" fontSize="11">0 h</text><text x="626" y="164" fill="#66746f" fontSize="11">12 h</text><text x="700" y="164" fill="#66746f" fontSize="11">24 h</text>
        <text x="668" y="268" fontWeight="600">BACS</text><text x="668" y="284" fill="#66746f">pilotage</text>
        <text x="120" y="322" fill="#66746f" fontSize="11.5"><tspan fill={dot}>●</tspan> capteur de zone    <tspan fill={bus}>—</tspan> bus de communication</text>
      </g>
    </svg>
  );
}
