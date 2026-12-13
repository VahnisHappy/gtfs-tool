import { useEffect } from 'react';

/**
 * The app's one theme switch: puts the `dark` class on <html> while `dark` is
 * true (index.css swaps the colour tokens and enables Tailwind's dark:
 * variant under it), and removes it when the caller unmounts.
 */
export default function useDarkClass(dark: boolean): void {
    useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle('dark', dark);
        return () => root.classList.remove('dark');
    }, [dark]);
}
