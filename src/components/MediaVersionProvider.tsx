"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type MediaVersionContextValue = {
  version: string;
  setVersion: (next: string) => void;
};

const MediaVersionContext = createContext<MediaVersionContextValue>({
  version: "0",
  setVersion: () => {},
});

export function MediaVersionProvider({
  version,
  children,
}: {
  version: string;
  children: ReactNode;
}) {
  const [current, setCurrent] = useState(version);

  useEffect(() => {
    setCurrent(version);
  }, [version]);

  const setVersion = useCallback((next: string) => {
    if (next && next !== "0") setCurrent(next);
  }, []);

  const value = useMemo(
    () => ({ version: current, setVersion }),
    [current, setVersion],
  );

  return (
    <MediaVersionContext.Provider value={value}>{children}</MediaVersionContext.Provider>
  );
}

export function useMediaVersion(): string {
  return useContext(MediaVersionContext).version;
}

/** After upload/replace — apply the bumped server media version so previews refresh. */
export function useSetMediaVersion(): (next: string) => void {
  return useContext(MediaVersionContext).setVersion;
}
