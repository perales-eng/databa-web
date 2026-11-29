"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { maybeHealChunkError } from "@/lib/chunk-heal";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[GlobalError]", error);
    maybeHealChunkError(error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <CardTitle>Algo salió mal</CardTitle>
          <CardDescription>
            Ocurrió un error inesperado. El equipo fue notificado.
            {error.digest ? ` Código: ${error.digest}` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* DIAGNÓSTICO TEMPORAL: muestra el error real en pantalla para
              debuggear la PWA (donde no hay consola accesible). Quitar luego. */}
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2 text-left text-[11px] leading-snug text-muted-foreground">
            [GlobalError] {String(error?.name ?? "")}: {String(error?.message ?? "")}
            {error?.digest ? `\ndigest: ${error.digest}` : ""}
            {error?.stack ? `\n\n${error.stack}` : ""}
          </pre>
          <div className="flex gap-2">
            <Button onClick={reset}>Reintentar</Button>
            <Link href="/">
              <Button variant="outline">Volver al inicio</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
