/** Demo mode: seeds sample data, shows the one-click role switcher and allows "reset demo data". Turn it off in production. */
export const isDemoMode = () => process.env.DEMO_MODE !== "false";
