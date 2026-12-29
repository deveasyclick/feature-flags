"use client";

import { faro } from "@grafana/faro-web-sdk";
import NextError from "next/error";
import { useEffect } from "react";

import { captureException } from "@/shared/analytics";
import env from "shared/env";

export default function GlobalError({
  error,
}: {
  readonly error: Error & { digest?: string };
}) {
  useEffect(() => {
    // PostHog receives the exception so the failure links to the session it
    // happened in. React hands a rendering failure to this boundary rather than
    // to the global handlers, so it has to be pushed to Grafana Faro
    // explicitly as well.
    captureException(error);

    if (env.faroUrl) {
      faro.api.pushError(error);
    }
  }, [error]);

  return (
    <html lang="en">
      <body>
        {/* `NextError` is the default Next.js error page component. Its type
        definition requires a `statusCode` prop. However, since the App Router
        does not expose status codes for errors, we simply pass 0 to render a
        generic error message. */}
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
