/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly YUNIFEST_SUPABASE_URL: string;
  readonly YUNIFEST_SUPABASE_ANON_KEY: string;
  readonly YUNIFEST_GOOGLE_DRIVE_SCRIPT_URL?: string;
  readonly VITE_GOOGLE_DRIVE_SCRIPT_URL?: string;
  readonly YUNIFEST_ADMIN_EMAIL?: string;
  readonly VITE_ADMIN_EMAIL?: string;
  readonly YUNIFEST_ADMIN_PASSWORD?: string;
  readonly VITE_ADMIN_PASSWORD?: string;
  readonly YUNIFEST_CASH_MODE_PIN?: string;
  readonly VITE_CASH_MODE_PIN?: string;
  readonly YUNIFEST_VERIFICATION_PIN?: string;
  readonly VITE_VERIFICATION_PIN?: string;
  readonly YUNIFEST_EMAILJS_SERVICE_ID?: string;
  readonly VITE_EMAILJS_SERVICE_ID?: string;
  readonly YUNIFEST_EMAILJS_TEMPLATE_ID?: string;
  readonly VITE_EMAILJS_TEMPLATE_ID?: string;
  readonly YUNIFEST_EMAILJS_PUBLIC_KEY?: string;
  readonly VITE_EMAILJS_PUBLIC_KEY?: string;
  readonly YUNIFEST_WHATSAPP_CHANNEL_URL?: string;
  readonly YUNIFEST_RESEND_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
