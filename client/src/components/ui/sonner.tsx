import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";

/** Dymki z komunikatami (zapisano, błąd…) w kolorach panelu – jasne albo ciemne razem z motywem. */
const Toaster = (props: ToasterProps) => {
  const { theme } = useTheme();
  const dark = theme === "dark";
  return (
    <Sonner
      theme={dark ? "dark" : "light"}
      className="toaster group"
      style={
        {
          "--normal-bg": dark ? "#12221a" : "#ffffff",
          "--normal-text": dark ? "#e6efe7" : "#102120",
          "--normal-border": dark ? "#26392d" : "#dce7d9",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
