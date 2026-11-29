"use client";

import * as React from "react";
import { AlertCircle, RotateCw } from "lucide-react";
import { maybeHealChunkError } from "@/lib/chunk-heal";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[AppError]", error);
    maybeHealChunkError(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertCircle className="h-5 w-5" />
          </div>
          <CardTitle>No pudimos cargar esta sección</CardTitle>
          <CardDescription>
            Probá de nuevo en un momento. {error.digest ? `(${error.digest})` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* DIAGNÓSTICO TEMPORAL: muestra el error real en pantalla para
              debuggear la PWA (donde no hay consola accesible). Quitar luego. */}
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2 text-left text-[11px] leading-snug text-muted-foreground">
            [AppError] {String(error?.name ?? "")}: {String(error?.message ?? "")}
            {error?.digest ? `\ndigest: ${error.digest}` : ""}
            {error?.stack ? `\n\n${error.stack}` : ""}
          </pre>
          <Button onClick={reset} size="sm">
            <RotateCw className="h-4 w-4" /> Reintentar
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
