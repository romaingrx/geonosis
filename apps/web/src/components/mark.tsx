export function Mark() {
	return (
		<svg
			aria-hidden
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={2.5}
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M20.7 7 12 2 3.3 7v10l8.7 5 8.7-5v-5H13" />
			<circle cx={12} cy={12} r={2.5} stroke="none" className="fill-primary" />
		</svg>
	);
}
