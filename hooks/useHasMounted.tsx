import React from "react";

const subscribe = () => () => {};

export const useHasMounted = () =>
  React.useSyncExternalStore(subscribe, () => true, () => false);
