import { forwardRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input, type InputProps } from "./Input";

/** Champ de mot de passe avec bouton « afficher / masquer » (annoncé comme un bouton à bascule). */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, "type" | "trailing">>(function PasswordInput(props, ref) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <Input
      ref={ref}
      {...props}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          className="flex min-h-touch min-w-touch items-center justify-center rounded-md text-text-muted transition-colors duration-fast hover:text-text sm:fine:min-h-9 sm:fine:min-w-9"
        >
          <Icon className="size-5" aria-hidden="true" />
        </button>
      }
    />
  );
});
