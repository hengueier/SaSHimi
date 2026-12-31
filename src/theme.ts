import { getStoredTheme } from "@/lib/themes";

const theme = getStoredTheme();
document.documentElement.dataset.theme = theme;
