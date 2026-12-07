"use client";
// Navigation commune à toutes les pages : barre latérale (grand écran) ou bandeau défilant (téléphone), regroupée par étape.
// Composant client uniquement pour surligner la page active (usePathname) ; aucun appel à la base.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

type NavItem = { href: string; label: string; icon: IconName };
const GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "Pilotage", items: [
    { href: "/dashboard", label: "Tableau de bord", icon: "dashboard" },
    { href: "/enjeux", label: "Réglementation", icon: "law" },
  ] },
  { title: "Patrimoine", items: [
    { href: "/batiment", label: "Bâtiment", icon: "building" },
    { href: "/surfaces", label: "Surfaces", icon: "layers" },
  ] },
  { title: "Données", items: [
    { href: "/collecte", label: "Consommations", icon: "bolt" },
    { href: "/usages", label: "Usages", icon: "chart" },
    { href: "/climat", label: "Climat", icon: "thermo" },
  ] },
  { title: "Analyse", items: [
    { href: "/comparateur", label: "Année de référence", icon: "calendar" },
    { href: "/conformite", label: "Conformité", icon: "shield" },
  ] },
  { title: "Déclaration", items: [
    { href: "/export", label: "Export OPERAT", icon: "upload" },
  ] },
];

export function AppHeader() {
  const pathname = usePathname() ?? "/";
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  return (
    <header className="app-side">
      <a href="#contenu" className="skip-link">Aller au contenu</a>
      <Link href="/" className="brand" aria-label="Mira Énergie, accueil">
        <span className="brand__mark" aria-hidden="true"><Icon name="logo" size={20} /></span>
        <span className="brand__text">
          <span className="brand__name">Mira Énergie</span>
          <span className="brand__tag">Décret tertiaire</span>
        </span>
      </Link>
      <nav aria-label="Navigation principale" className="app-nav">
        {GROUPS.map((g) => (
          <div key={g.title} className="app-nav__group">
            <p className="app-nav__title">{g.title}</p>
            {g.items.map((n) => {
              const active = isActive(n.href);
              return (
                <Link key={n.href} href={n.href} className={active ? "app-nav__link is-active" : "app-nav__link"} aria-current={active ? "page" : undefined}>
                  <Icon name={n.icon} size={18} />
                  <span>{n.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="app-side__foot">
        <Link href="/securite" className={isActive("/securite") ? "app-nav__link is-active" : "app-nav__link"} aria-current={isActive("/securite") ? "page" : undefined}>
          <Icon name="lock" size={18} />
          <span>Compte et accès</span>
        </Link>
        <p className="app-side__note">Prototype · site de démonstration fictif</p>
      </div>
    </header>
  );
}
