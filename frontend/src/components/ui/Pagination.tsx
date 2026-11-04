import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";

export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, pageCount, onPageChange }: PaginationProps) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        leadingIcon={<ChevronLeft className="size-4" aria-hidden="true" />}
      >
        Précédent
      </Button>
      <p className="text-caption tabular-nums text-text-muted" aria-live="polite">
        Page {page} sur {pageCount}
      </p>
      <Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
        Suivant
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
    </nav>
  );
}
