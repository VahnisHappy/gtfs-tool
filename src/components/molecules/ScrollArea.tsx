import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { hasMoreBelow } from './scrollFade';

export type ScrollAreaProps = {
    children: ReactNode;
    className?: string;
};

/**
 * The scrolling part of a list in the floating editor panel: takes the space
 * left in its flex column (flex-1 min-h-0), shows a thin scrollbar in the
 * glass colours, and fades its bottom edge while more content is below.
 */
export default function ScrollArea({ children, className = '' }: ScrollAreaProps) {
    const ref = useRef<HTMLDivElement>(null);
    const [moreBelow, setMoreBelow] = useState(false);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const update = () => setMoreBelow(hasMoreBelow(el.scrollHeight, el.scrollTop, el.clientHeight));
        update();
        el.addEventListener('scroll', update, { passive: true });
        // The area resizes with the window; its content changes as rows are added or removed
        const resize = new ResizeObserver(update);
        resize.observe(el);
        const mutation = new MutationObserver(update);
        mutation.observe(el, { childList: true, subtree: true });
        return () => {
            el.removeEventListener('scroll', update);
            resize.disconnect();
            mutation.disconnect();
        };
    }, []);

    return (
        <div
            ref={ref}
            className={`min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-color:var(--glass-scrollbar)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-glass-scrollbar [&::-webkit-scrollbar-track]:bg-transparent ${
                moreBelow ? '[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]' : ''
            } ${className}`}
        >
            {children}
        </div>
    );
}
