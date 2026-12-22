import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        chat: {
          blue: "#0866FF", // Azul principal da Meta
          lightBlue: "#4F8CFF", // Azul médio para transição
          skyBlue: "#A5C8FF", // Azul claro para suavidade
          paleBlue: "#DDEBFF", // Azul bem claro para fundo
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        control: "12px",
        panel: "16px",
        modal: "24px",
        composer: "20px",
        tray: "20px",
      },
      fontSize: {
        caption: ["12px", "16px"],
        chat: ["var(--chat-font-size)", "1.5"],
        "chat-meta": ["var(--chat-meta-size)", "1.35"],
        "chat-question": ["var(--chat-question-size)", "1.5"],
        "chat-label": ["var(--chat-label-size)", "1.35"],
        "chat-hint": ["var(--chat-hint-size)", "1.35"],
      },
      height: {
        control: "48px",
        "control-compact": "36px",
        "control-mini": "32px",
        touch: "44px",
        composer: "var(--composer-control)",
        "composer-icon": "var(--composer-icon)",
        "chat-avatar": "var(--chat-avatar)",
        "chat-option-number": "var(--chat-option-number)",
        "chat-word-piece": "var(--chat-word-piece)",
        "chat-word-field": "var(--chat-word-field)",
        // Opcao "Recomendado" da modal: o espaco reservado durante a geracao tem
        // a altura do card pronto, para a lista nao pular.
        recommendation: "80px",
      },
      width: {
        "control-mini": "32px",
        composer: "var(--composer-control)",
        "composer-icon": "var(--composer-icon)",
        "chat-avatar": "var(--chat-avatar)",
        "chat-option-number": "var(--chat-option-number)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "bounce-subtle": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
        typing: {
          "0%": { width: "0%" },
          "100%": { width: "100%" },
        },
        "message-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "typing-dot": {
          "0%, 80%, 100%": { transform: "translateY(0)", opacity: "0.6" },
          "40%": { transform: "translateY(-4px)", opacity: "1" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 1s ease-out",
        "bounce-subtle": "bounce-subtle 3s infinite ease-in-out",
        typing: "typing 2s steps(40, end)",
        "message-in": "message-in 260ms ease-out",
        "typing-dot": "typing-dot 0.9s ease-in-out infinite",
      },
      // `prose-fluizer`: as cores leem as variaveis do tema, entao claro e
      // escuro saem do mesmo seletor, sem prose-invert.
      typography: {
        fluizer: {
          css: {
            "--tw-prose-body": "hsl(var(--foreground) / 0.85)",
            "--tw-prose-headings": "hsl(var(--foreground))",
            "--tw-prose-lead": "hsl(var(--muted-foreground))",
            "--tw-prose-links": "hsl(var(--primary))",
            "--tw-prose-bold": "hsl(var(--foreground))",
            "--tw-prose-counters": "hsl(var(--muted-foreground))",
            "--tw-prose-bullets": "hsl(var(--muted-foreground))",
            "--tw-prose-hr": "hsl(var(--border))",
            "--tw-prose-quotes": "hsl(var(--foreground))",
            "--tw-prose-quote-borders": "hsl(var(--border))",
            "--tw-prose-captions": "hsl(var(--muted-foreground))",
            "--tw-prose-code": "hsl(var(--foreground))",
            "--tw-prose-th-borders": "hsl(var(--border))",
            "--tw-prose-td-borders": "hsl(var(--border))",
          },
        },
      },
      minHeight: {
        "screen-dvh": "100dvh",
        touch: "44px",
        "composer-field": "var(--composer-field)",
        recommendation: "80px",
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    require("@tailwindcss/typography"),
    // Hover real so com mouse (evita o hover grudado do iOS) e o mesmo estilo
    // no :active, que e o retorno visual do toque no celular.
    plugin(({ addVariant }) => {
      addVariant("hover", ["@media (hover: hover) { &:hover }", "&:active"]);
    }),
  ],
} satisfies Config;
