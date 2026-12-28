'use client';

import React from "react";
import dict from "./dict";

export type Translator = <T = string>(key: string) => T;

export const getT = (lang: string): Translator =>
  ((key: string) => dict[lang || "en"]?.[key] || key) as Translator;


const IntlContext =
  React.createContext<{ t: Translator }>
  ({ t: getT("en") });

export const IntlContextProvider = ({
  children,
  lang = "en",
}: {
  children: React.ReactNode;
  lang?: string;
}) => {
  const contextValue = React.useMemo(() => ({ t: getT(lang) }), [lang]);

  return <IntlContext.Provider value={contextValue}>{children}</IntlContext.Provider>;
};

export const useIntl = () => React.useContext(IntlContext);

const subscribeToLanguage = (onChange: () => void) => {
  window.addEventListener("languagechange", onChange);
  return () => window.removeEventListener("languagechange", onChange);
};

const getBrowserLanguage = () => {
  const lang = navigator.language.split("-")[0];
  return dict[lang] ? lang : "en";
};

const getServerLanguage = () => "en";

export const useIntlFromBrowser = () => {
  const lang = React.useSyncExternalStore(
    subscribeToLanguage, getBrowserLanguage, getServerLanguage);
  return React.useMemo(
    () => ({ t: getT(lang) }),
    [lang]);
}
