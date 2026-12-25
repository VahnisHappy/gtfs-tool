import { createContext, useContext, type ReactNode } from 'react';

/** The gallery's light/dark switch, for samples that follow it on their own (a store's map style) */
export const GalleryDark = createContext(false);
export const useGalleryDark = () => useContext(GalleryDark);

/** A handler the samples don't need */
export const noop = () => {};

/** One component in the menu: its name (the ?c= link) and the files an edit to it touches */
export type GalleryEntryMeta = {
    name: string;
    /** Paths from the project root, e.g. src/components/molecules/Notice.tsx */
    files: string[];
};

/** A group's menu entries (its *.meta.ts), loaded with the page; the samples load on opening */
export type GalleryGroupMeta = {
    id: string;
    title: string;
    entries: GalleryEntryMeta[];
};

/** A group's samples (its .tsx), by entry name */
export type GalleryGroupSamples = Record<string, () => ReactNode>;
