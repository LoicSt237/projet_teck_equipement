import { useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Breadcrumb } from "../../components/ui/Breadcrumb";
import { Button } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Overlay";
import { Select } from "../../components/ui/Select";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { ErrorState } from "../../components/ui/States";
import { Textarea } from "../../components/ui/Textarea";
import { useToast } from "../../components/ui/Toast";
import { EQUIPMENT_CONDITION_LABELS, STATUS_LABELS } from "../../data/labels";
import { invalidateResources, useCategories, useEquipment, useMockData, useSuppliers } from "../../data/providers";
import type { Category, Equipment, Supplier } from "../../data/types";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { useApi } from "../../session/SessionProvider";
import { useForm, type SubmitResult } from "../../lib/useForm";
import {
  EMPTY_EQUIPMENT,
  EQUIPMENT_FIELDS,
  SELECTABLE_STATUSES,
  toApiPayload,
  validateEquipment,
  type EquipmentField,
  type EquipmentValues,
} from "./equipmentValidation";

const toValues = (e: Equipment): EquipmentValues => ({
  name: e.name,
  serialNumber: e.serialNumber,
  categoryId: e.categoryId,
  supplierId: e.supplierId ?? "",
  brand: e.brand ?? "",
  model: e.model ?? "",
  barcode: e.barcode ?? "",
  location: e.location ?? "",
  // Un équipement affecté garde son statut : il n'est pas modifiable ici (réservé aux affectations).
  status: e.status,
  condition: e.condition,
  purchaseDate: e.purchaseDate?.slice(0, 10) ?? "",
  purchasePrice: e.purchasePrice === null ? "" : String(e.purchasePrice),
  warrantyEndDate: e.warrantyEndDate?.slice(0, 10) ?? "",
  commissionedAt: e.commissionedAt?.slice(0, 10) ?? "",
  decommissionedAt: e.decommissionedAt?.slice(0, 10) ?? "",
  notes: e.notes ?? "",
});

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} subtitle={description} />
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </Card>
  );
}

const CONDITION_OPTIONS = Object.entries(EQUIPMENT_CONDITION_LABELS).map(([value, label]) => ({ value, label }));

/**
 * Catégories et fournisseurs proposés par le formulaire. Mode `mock` : lus directement dans les jeux fictifs (l'aperçu
 * `?etat=erreur` de cet écran concerne l'envoi, pas ces listes). Mode `api` : lus depuis l'API, avec leur état de chargement.
 */
function useEquipmentChoices(): { categories: Category[]; suppliers: Supplier[]; loading: boolean; failed: boolean; reload: () => void } {
  const api = useApi();
  const { db } = useMockData();
  const categories = useCategories();
  const suppliers = useSuppliers();
  if (!api) return { categories: db.categories, suppliers: db.suppliers, loading: false, failed: false, reload: () => {} };
  return {
    categories: categories.data ?? [],
    suppliers: suppliers.data ?? [],
    loading: categories.status === "loading" || suppliers.status === "loading",
    failed: categories.status === "error" || suppliers.status === "error",
    reload: () => {
      categories.reload();
      suppliers.reload();
    },
  };
}

function EquipmentForm({ equipment }: { equipment?: Equipment }) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { db } = useMockData();
  const api = useApi();
  const choices = useEquipmentChoices();
  const createdId = useRef<string | null>(null);
  const editing = Boolean(equipment);
  const [leaving, setLeaving] = useState(false);
  const [duplicateOf, setDuplicateOf] = useState<Equipment | null>(null);
  const assigned = equipment?.status === "ASSIGNED";

  const form = useForm<EquipmentField>({
    fields: EQUIPMENT_FIELDS,
    initial: equipment ? toValues(equipment) : EMPTY_EQUIPMENT,
    validate: (values) => validateEquipment(values, { currentStatus: equipment?.status }),
    submit: async (values, { forcedError }): Promise<SubmitResult<EquipmentField>> => {
      setDuplicateOf(null);
      // Mode api : envoi réel (création ou modification), erreurs de l'API rattachées aux champs.
      if (api) {
        // Un équipement affecté garde son statut : l'API l'accepte seulement inchangé, on ne l'envoie donc pas.
        const { status, ...rest } = toApiPayload(values);
        const body = equipment && status === equipment.status ? rest : { ...rest, status };
        try {
          if (equipment) {
            await api.patch(`/equipments/${encodeURIComponent(equipment.id)}`, body);
          } else {
            createdId.current = (await api.post<Equipment>("/equipments", body)).data.id;
          }
          invalidateResources("equipment");
          return { ok: true };
        } catch (error) {
          const serial = values.serialNumber.trim();
          const result = apiErrorToSubmitResult<EquipmentField>(error, {
            fields: EQUIPMENT_FIELDS,
            codes: { SERIAL_NUMBER_ALREADY_EXISTS: { field: "serialNumber", message: "Ce numéro de série est déjà utilisé par un autre équipement." } },
          });
          // Doublon : on retrouve la fiche existante pour proposer d'y aller (recherche exacte sur le numéro de série).
          if (!result.ok && result.fieldErrors?.serialNumber && result.focus === "serialNumber") {
            try {
              const found = await api.get<Equipment[]>("/equipments", { query: { search: serial, limit: 10 } });
              setDuplicateOf(found.data.find((e) => e.serialNumber.toLowerCase() === serial.toLowerCase() && e.id !== equipment?.id) ?? null);
            } catch {
              /* le lien est un confort : l'erreur du champ suffit */
            }
          }
          return result;
        }
      }
      if (forcedError) {
        return { ok: false, formError: { title: "Enregistrement impossible", detail: "Le serveur ne répond pas. Vos saisies sont conservées : réessayez dans un instant." } };
      }
      const serial = values.serialNumber.trim().toLowerCase();
      const existing = db.equipments.find((e) => e.serialNumber.toLowerCase() === serial && e.id !== equipment?.id);
      if (existing) {
        setDuplicateOf(existing);
        return {
          ok: false,
          fieldErrors: { serialNumber: "Ce numéro de série est déjà utilisé par un autre équipement." },
          focus: "serialNumber",
        };
      }
      return { ok: true };
    },
    onSuccess: (values) => {
      notify({
        tone: "success",
        title: editing ? "Modifications enregistrées" : "Équipement créé",
        description: `${values.name.trim()} (${values.serialNumber.trim()})`,
      });
      // Après une création réelle, on ouvre la fiche du nouvel équipement ; en démonstration, on revient à la liste.
      navigate(equipment ? `/equipements/${equipment.id}` : createdId.current ? `/equipements/${createdId.current}` : "/equipements");
    },
  });

  const backTo = equipment ? `/equipements/${equipment.id}` : "/equipements";
  const cancel = () => (form.isDirty ? setLeaving(true) : navigate(backTo));

  const statusOptions = (assigned ? (["ASSIGNED"] as const) : SELECTABLE_STATUSES).map((value) => ({ value, label: STATUS_LABELS[value] }));
  const categoryOptions = choices.categories.map((c) => ({ value: c.id, label: c.name }));
  const supplierOptions = [{ value: "", label: "Aucun fournisseur" }, ...choices.suppliers.map((s) => ({ value: s.id, label: s.name }))];

  return (
    <form onSubmit={form.handleSubmit} noValidate className="space-y-6">
      {choices.failed && (
        <Alert tone="danger" title="Les catégories ou les fournisseurs n'ont pas pu être chargés">
          <Button variant="secondary" size="sm" onClick={choices.reload}>
            Réessayer
          </Button>
        </Alert>
      )}
      {form.formError && (
        <Alert tone="danger" title={form.formError.title}>
          {form.formError.detail}
        </Alert>
      )}

      <Section title="Identification" description="Le numéro de série doit être unique dans le parc.">
        <Input label="Nom" required autoComplete="off" {...form.field("name")} className="sm:col-span-2" />
        <div>
          <Input label="Numéro de série" required autoComplete="off" {...form.field("serialNumber")} />
          {duplicateOf && (
            <p className="mt-1 text-caption">
              <Link to={`/equipements/${duplicateOf.id}`} className="underline underline-offset-4">
                Voir la fiche de « {duplicateOf.name} »
              </Link>
            </p>
          )}
        </div>
        <Input label="Code-barres" autoComplete="off" {...form.field("barcode")} />
        <Select label="Catégorie" required placeholder={choices.loading ? "Chargement…" : "Choisir une catégorie"} options={categoryOptions} disabled={choices.loading} {...form.field("categoryId")} />
        <Select label="Fournisseur" options={supplierOptions} {...form.field("supplierId")} />
        <Input label="Marque" autoComplete="off" {...form.field("brand")} />
        <Input label="Modèle" autoComplete="off" {...form.field("model")} />
      </Section>

      <Section title="Localisation et état">
        <Input label="Emplacement" autoComplete="off" hint="Bâtiment, bureau, armoire…" {...form.field("location")} className="sm:col-span-2" />
        <Select
          label="Statut"
          options={statusOptions}
          disabled={assigned}
          hint={assigned ? "Cet équipement est affecté : retournez-le pour changer son statut." : undefined}
          {...form.field("status")}
        />
        <Select label="État" options={CONDITION_OPTIONS} {...form.field("condition")} />
      </Section>

      <Section title="Achat et garantie">
        <Input label="Date d'achat" type="date" {...form.field("purchaseDate")} />
        <Input
          label="Prix d'achat"
          inputMode="decimal"
          autoComplete="off"
          placeholder="850 000"
          trailing={<span className="text-caption text-text-muted">FCFA</span>}
          {...form.field("purchasePrice")}
        />
        <Input label="Fin de garantie" type="date" {...form.field("warrantyEndDate")} />
        <span className="hidden sm:block" aria-hidden="true" />
        <Input label="Mise en service" type="date" {...form.field("commissionedAt")} />
        <Input label="Mise hors service" type="date" {...form.field("decommissionedAt")} />
      </Section>

      <Card>
        <CardHeader title="Notes" />
        <Textarea
          label="Informations complémentaires"
          maxLength={2000}
          hint={editing ? undefined : "La photo s'ajoute depuis la fiche, une fois l'équipement enregistré."}
          {...form.field("notes")}
        />
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={cancel}>
          Annuler
        </Button>
        <Button type="submit" loading={form.submitting}>
          {editing ? "Enregistrer les modifications" : "Créer l'équipement"}
        </Button>
      </div>

      <Modal
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Abandonner la saisie ?"
        description="Les informations saisies ne seront pas enregistrées."
        footer={
          <>
            <Button variant="secondary" data-autofocus onClick={() => setLeaving(false)}>
              Continuer la saisie
            </Button>
            <Button variant="danger" onClick={() => navigate(backTo)}>
              Abandonner
            </Button>
          </>
        }
      />
    </form>
  );
}

function PageFrame({ title, crumbs, children }: { title: string; crumbs: { label: string; to?: string }[]; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <Breadcrumb items={crumbs} />
        <h1 className="text-h1 font-semibold text-text">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function NewEquipmentPage() {
  return (
    <PageFrame title="Nouvel équipement" crumbs={[{ label: "Équipements", to: "/equipements" }, { label: "Nouvel équipement" }]}>
      <EquipmentForm />
    </PageFrame>
  );
}

export function EditEquipmentPage() {
  const { id = "" } = useParams();
  const resource = useEquipment(id);

  if (resource.status === "loading") {
    return (
      <PageFrame title="Modifier l'équipement" crumbs={[{ label: "Équipements", to: "/equipements" }, { label: "Modifier" }]}>
        <LoadingRegion label="Chargement de l'équipement">
          <Skeleton className="h-64 w-full" />
        </LoadingRegion>
      </PageFrame>
    );
  }
  if (resource.status === "error" || !resource.data) {
    const notFound = resource.error?.code === "EQUIPMENT_NOT_FOUND" || resource.error?.status === 404 || resource.error?.status === 400;
    return (
      <PageFrame title="Modifier l'équipement" crumbs={[{ label: "Équipements", to: "/equipements" }, { label: "Modifier" }]}>
        <ErrorState
          title={notFound ? "Équipement introuvable" : "Chargement impossible"}
          description={notFound ? "Il a peut-être été supprimé." : "Réessayez dans un instant."}
          onRetry={notFound ? undefined : resource.reload}
        />
      </PageFrame>
    );
  }
  const e = resource.data;
  return (
    <PageFrame
      title={`Modifier « ${e.name} »`}
      crumbs={[{ label: "Équipements", to: "/equipements" }, { label: e.name, to: `/equipements/${e.id}` }, { label: "Modifier" }]}
    >
      <EquipmentForm equipment={e} />
    </PageFrame>
  );
}
