// Vocabulaire métier partagé : valeurs autorisées des champs « texte libre » du schéma
// (Annexe B). Une valeur nouvelle s'ajoute ICI, par PR, pour que tout le monde parle pareil.

export const USER_ROLES = ["OWNER", "TENANT", "ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const EFA_ROLES = ["OWNER_OCCUPIER", "LANDLORD", "TENANT"] as const;
export type EfaRole = (typeof EFA_ROLES)[number];

export const ENTITY_TYPES = ["SASU", "SCI", "COLLECTIVITE", "PARTICULAR"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

// Énergies collectées, en kWh de la facture (gaz : kWh PCS ; propane : kWh PCI), jamais en m³, kg ou litres.
// Pour les additionner : coefficients d'énergie finale de src/lib/final-energy.ts (D25).
//  ELECTRICITY  électricité (PRM, gestionnaire de réseau Enedis)
//  GAS          gaz naturel (PCE, gestionnaire de réseau GRDF)
//  PROPANE      propane en citerne (pas de réseau : factures de livraison du fournisseur) — bureaux du site de démo (D21)
export const ENERGY_TYPES = ["ELECTRICITY", "GAS", "PROPANE"] as const;
export type EnergyType = (typeof ENERGY_TYPES)[number];

// Origine d'une donnée de consommation = les 5 modes de collecte (phase 02).
//  PDF           mode 1  import PDF/Excel
//  MANUAL        mode 2  saisie manuelle
//  (mode 3, la demande d'historique par email, ne produit pas de donnée : le fichier reçu arrive ensuite par PDF ou export)
//  ENEDIS_EXPORT mode 4  export de l'espace client Enedis
//  GRDF_EXPORT   mode 4  export de l'espace client GRDF
//  ENEDIS_API    mode 5  API ACD simulée (puis réelle en phase 2 du projet)
export const CONSUMPTION_SOURCES = ["PDF", "MANUAL", "ENEDIS_EXPORT", "GRDF_EXPORT", "ENEDIS_API"] as const;
export type ConsumptionSource = (typeof CONSUMPTION_SOURCES)[number];

export const REFERENCE_TYPES = ["CATEGORY", "SUBCATEGORY", "CABS_THRESHOLD"] as const;
export type ReferenceType = (typeof REFERENCE_TYPES)[number];

// Plage d'années acceptée pour les consommations (référence 2010-2019 + suivi jusqu'à aujourd'hui).
export const MIN_YEAR = 2010;
export function maxYear(now = new Date()): number {
  return now.getFullYear();
}

// Usages d'une énergie, pour la répartition issue d'un audit énergétique (D29, table UsageShare).
// OPERAT ne demande que le chauffage et le refroidissement (colonnes Chauffage_conso_* et Refroidissement_conso_*) :
// ce sont les seuls usages corrigés du climat. Les autres servent à la lecture de l'audit.
//  HEATING      chauffage (chaudière, PAC, convecteurs, batterie chaude d'une CTA)
//  COOLING      refroidissement : climatisation, batterie froide d'une CTA, froid commercial ou logistique (RG 81.1)
//  VENTILATION  ventilation et CTA (moteurs des ventilateurs)
//  HOT_WATER    eau chaude sanitaire
//  LIGHTING     éclairage
//  COOKING      cuisson
//  IT           bureautique, informatique et équipements
//  OTHER        autres usages
export const ENERGY_USES = ["HEATING", "COOLING", "VENTILATION", "HOT_WATER", "LIGHTING", "COOKING", "IT", "OTHER"] as const;
export type EnergyUse = (typeof ENERGY_USES)[number];
/** Usages corrigés du climat et déclarés à part dans OPERAT. */
export const CLIMATE_USES = ["HEATING", "COOLING"] as const satisfies readonly EnergyUse[];

export const USAGE_SOURCES = ["AUDIT", "ESTIMATION"] as const;
export type UsageSource = (typeof USAGE_SOURCES)[number];
