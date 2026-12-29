import React, { useState } from 'react';
import { getPublicProvider } from "@/api/content";
import { LinkDesc } from "@/types";

export const usePublicProvider = (slug: string) => {
  const [provider, setProvider] = useState<LinkDesc | null>(null);
  React.useEffect(() => {
    getPublicProvider(slug)
      .then(setProvider)
      .catch(() => {
        console.error("Failed to fetch provider");
        setProvider(false)
      });
  }, [slug]);

  return provider;
}
