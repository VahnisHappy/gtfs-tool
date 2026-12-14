export type ButtonActionProps = {
    label?: string,
    onClick?: () => void,
    disabled?: boolean,
    variant?: 'primary' | 'secondary',
    /** Fill the width of the container (e.g. one cell of a button row) */
    fullWidth?: boolean,
}

export default function ButtonAction({ label, onClick, disabled, variant = 'primary', fullWidth = false }: ButtonActionProps) {
    const baseClass = `inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md shadow transition-colors min-w-[120px] justify-center${fullWidth ? ' w-full' : ''}`;
    const variantClass = disabled
        ? 'bg-gray-300 text-white cursor-not-allowed'
        : variant === 'secondary'
            ? 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
            : 'bg-primary text-white hover:bg-primary-hover active:bg-primary-hover focus:ring-primary';

    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className={`${baseClass} ${variantClass}`}
            aria-label={label}
        >
            {label}
        </button>
    )
}