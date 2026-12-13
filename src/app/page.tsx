import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import { MODULES } from "@/modules/registry";
import { buildKpis, fmtKwh, fmtKwhPerM2, loadBuildingView, loadDashboard } from "@/modules/dashboard";
import { Building3D } from "@/modules/dashboard/Building3D";

// Accueil : le bâtiment en 3D, les chiffres clés de l'EFA affichée, puis le parcours en sept étapes.
// Lecture seule ; si la base ne répond pas, les chiffres et la maquette disparaissent et le parcours reste.
export const dynamic = "force-dynamic";

const PARCOURS: { href: string; title: string; icon: IconName }[] = [
  { href: "/surfaces", title: "Surfaces", icon: "layers" },
  { href: "/collecte", title: "Consommations", icon: "bolt" },
  { href: "/climat", title: "Climat", icon: "thermo" },
  { href: "/comparateur", title: "Année de référence", icon: "calendar" },
  { href: "/conformite", title: "Conformité", icon: "shield" },
  { href: "/dashboard", title: "Trajectoire", icon: "chart" },
  { href: "/export", title: "Déclaration OPERAT", icon: "upload" },
];

const VERDICT_COLOR: Record<string, string> = { CONFORME: "var(--ok)", NON_CONFORME: "var(--ko)", INDETERMINE: "var(--warn)" };

export default async function Home() {
  const [view, dash] = await Promise.all([loadBuildingView(), loadDashboard().catch(() => null)]);
  const kpis = dash ? buildKpis(dash) : null;
  const verdict = dash?.sections.verdict.ok ? dash.sections.verdict.data : null;

  return (
    <main className="page page-wide">
      <section className="home-hero">
        <div>
          <p className="eyebrow">Décret tertiaire · objectif 2030</p>
          <h1>Pilotez la conformité de vos bâtiments</h1>
          <p className="home-lead">Surfaces, consommations, objectifs et déclaration OPERAT réunis dans un seul parcours.</p>
          <p className="home-actions">
            <Link href="/dashboard" className="btn-primary">Tableau de bord <Icon name="arrow" size={16} /></Link>
            <Link href="/enjeux" className="btn-secondary">Comprendre la réglementation</Link>
          </p>
        </div>
        {view && <Building3D model={view.model} selectedEfaId={view.selectedEfaId} linkBase="/dashboard" caption={view.label} />}
      </section>

      {dash && (
        <ul className="home-kpis" aria-label="Chiffres clés de l'EFA affichée">
          <li className="home-kpi">
            <span className="home-kpi__label">Verdict 2030</span>
            <span className="home-kpi__value" style={{ color: verdict ? VERDICT_COLOR[verdict.status] : undefined }}>{verdict ? verdict.statusLabel : "—"}</span>
            <span className="home-kpi__sub">{dash.sections.site.ok ? dash.sections.site.data.efaLabel : ""}</span>
          </li>
          <li className="home-kpi">
            <span className="home-kpi__label">Consommation {kpis?.current?.year ?? ""}</span>
            <span className="home-kpi__value">{fmtKwh(kpis?.current?.rawKwh ?? null)}</span>
            <span className="home-kpi__sub">brute, toutes énergies</span>
          </li>
          <li className="home-kpi">
            <span className="home-kpi__label">Objectif 2030</span>
            <span className="home-kpi__value">{fmtKwh(kpis?.target2030?.kwh ?? null)}</span>
            <span className="home-kpi__sub">voie la plus favorable</span>
          </li>
          <li className="home-kpi">
            <span className="home-kpi__label">Intensité</span>
            <span className="home-kpi__value">{fmtKwhPerM2(kpis?.correctedKwhPerM2 ?? null)}</span>
            <span className="home-kpi__sub">corrigée du climat</span>
          </li>
        </ul>
      )}

      <h2 className="home-h2">Le parcours</h2>
      <ol className="home-steps">
        {PARCOURS.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="card">
              <span className="home-step-num" aria-hidden="true"><Icon name={p.icon} size={18} /></span>
              <h3>{p.title}</h3>
            </Link>
          </li>
        ))}
      </ol>

      <details className="home-team">
        <summary>Carte du projet (équipe)</summary>
        <ul className="grid">
          {MODULES.map((m) => (
            <li key={m.slug}>
              <Link href={`/${m.slug}`} className="card">
                <p className="eyebrow">Phase {String(m.phase).padStart(2, "0")} · {m.track}</p>
                <h3>{m.title}</h3>
                <p>{m.summary}</p>
              </Link>
            </li>
          ))}
        </ul>
        <p className="status">État de la base : <a href="/api/health">/api/health</a></p>
      </details>
    </main>
  );
}
