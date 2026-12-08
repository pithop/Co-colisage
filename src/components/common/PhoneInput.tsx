import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check, ChevronDown, Globe, Search } from "lucide-react";
import {
  COUNTRIES,
  DEFAULT_COUNTRY_ISO,
  findCountryByDialCode,
  findCountryByIso,
  formatE164,
  type CountryDialEntry,
} from "../../data/countries";

export interface PhoneInputProps {
  value: string;
  onChange: (e164: string) => void;
  onCountryChange?: (country: CountryDialEntry) => void;
  countryIso?: string;
  label?: string;
  error?: string;
  required?: boolean;
  id?: string;
  name?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

function getDefaultCountry(iso?: string): CountryDialEntry {
  return (
    (iso ? findCountryByIso(iso) : undefined) ||
    findCountryByIso(DEFAULT_COUNTRY_ISO) ||
    COUNTRIES[0]
  );
}

export function PhoneInput({
  value,
  onChange,
  onCountryChange,
  countryIso,
  label,
  error,
  required = false,
  id,
  name,
  disabled = false,
  placeholder,
  className = "",
}: PhoneInputProps) {
  const generatedId = useId();
  const inputId = id || `${generatedId}-phone`;
  const listboxId = `${generatedId}-listbox`;

  const [selectedCountry, setSelectedCountry] = useState<CountryDialEntry>(() => {
    if (value && value.trim().startsWith("+")) {
      return findCountryByDialCode(value) || getDefaultCountry(countryIso);
    }
    return getDefaultCountry(countryIso);
  });

  const [localNumber, setLocalNumber] = useState<string>(() => {
    const trimmed = (value || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("+")) {
      const matched = findCountryByDialCode(trimmed);
      if (matched) {
        return trimmed.slice(matched.dialCode.length).trim();
      }
    }
    return trimmed;
  });

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync external E.164 value changes
  useEffect(() => {
    const trimmed = (value || "").trim();
    if (!trimmed) {
      setLocalNumber("");
      return;
    }
    if (trimmed.startsWith("+")) {
      const matched = findCountryByDialCode(trimmed);
      if (matched) {
        setSelectedCountry((prev) =>
          prev.iso === matched.iso ? prev : matched,
        );
        const rest = trimmed.slice(matched.dialCode.length).trim();
        setLocalNumber((prev) =>
          prev.replace(/\D/g, "").replace(/^0+/, "") ===
          rest.replace(/\D/g, "").replace(/^0+/, "")
            ? prev
            : rest,
        );
        return;
      }
    }
    setLocalNumber(trimmed);
  }, [value]);

  // Sync external countryIso prop when provided
  useEffect(() => {
    if (!countryIso) return;
    const matched = findCountryByIso(countryIso);
    if (matched && matched.iso !== selectedCountry.iso) {
      setSelectedCountry(matched);
      if (localNumber.trim()) {
        onChange(formatE164(matched.dialCode, localNumber));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countryIso]);

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.dialCode.includes(q),
    );
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  const handleSelectCountry = (country: CountryDialEntry) => {
    setSelectedCountry(country);
    setOpen(false);
    setQuery("");
    onCountryChange?.(country);
    if (localNumber.trim()) {
      onChange(formatE164(country.dialCode, localNumber));
    }
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleLocalChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith("+")) {
      const matched = findCountryByDialCode(trimmed);
      if (matched) {
        setSelectedCountry(matched);
        onCountryChange?.(matched);
        const rest = trimmed.slice(matched.dialCode.length).trim();
        setLocalNumber(rest);
        onChange(formatE164(matched.dialCode, rest));
        return;
      }
    }
    setLocalNumber(raw);
    onChange(formatE164(selectedCountry.dialCode, raw));
  };

  const handleDropdownKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredCountries.length ? (prev + 1) % filteredCountries.length : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredCountries.length
          ? (prev - 1 + filteredCountries.length) % filteredCountries.length
          : 0,
      );
    } else if (e.key === "Enter" && filteredCountries[activeIndex]) {
      e.preventDefault();
      handleSelectCountry(filteredCountries[activeIndex]);
    }
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5"
        >
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}

      <div
        className={`flex items-stretch rounded-xl border bg-white dark:bg-neutral-900 transition-all ${
          error
            ? "border-red-500 ring-1 ring-red-500/30"
            : "border-neutral-200 dark:border-neutral-800 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20"
        } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
      >
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-label={`Indicatif pays : ${selectedCountry.name} (${selectedCountry.dialCode})`}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 px-3 py-2.5 border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-l-xl text-xs font-medium text-neutral-900 dark:text-neutral-100 transition-colors shrink-0 focus:outline-none"
        >
          <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-neutral-200/80 dark:bg-neutral-700 text-[10px] font-bold tracking-wider text-neutral-800 dark:text-neutral-100">
            {selectedCountry.iso}
          </span>
          <span className="font-mono text-xs font-semibold text-neutral-700 dark:text-neutral-200">
            {selectedCountry.dialCode}
          </span>
          <ChevronDown
            size={14}
            className={`text-neutral-500 transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        <input
          id={inputId}
          name={name}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          required={required}
          disabled={disabled}
          value={localNumber}
          onChange={(e) => handleLocalChange(e.target.value)}
          placeholder={placeholder || selectedCountry.placeholder}
          aria-invalid={Boolean(error)}
          className="flex-1 min-w-0 !h-auto !border-0 !bg-transparent !shadow-none !ring-0 !py-2.5 !px-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:!outline-none"
        />
      </div>

      {open && (
        <div
          onKeyDown={handleDropdownKeyDown}
          className="absolute left-0 right-0 z-50 mt-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-xl overflow-hidden"
        >
          <div className="p-2 border-b border-neutral-100 dark:border-neutral-800">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un pays, code ISO ou indicatif…"
                aria-label="Rechercher un pays"
                className="w-full !h-9 !pl-9 !pr-3 !py-1.5 !rounded-lg !border !border-neutral-200 dark:!border-neutral-700 !bg-neutral-50 dark:!bg-neutral-800 !text-xs !text-neutral-900 dark:!text-neutral-100 placeholder:text-neutral-400 focus:!outline-none focus:!ring-2 focus:!ring-blue-500/30"
              />
            </div>
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Liste des pays et indicatifs"
            className="max-h-60 overflow-y-auto py-1 divide-y divide-neutral-50 dark:divide-neutral-800/60"
          >
            {filteredCountries.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Aucun pays trouvé pour « {query} »
              </li>
            ) : (
              filteredCountries.map((country, idx) => {
                const isSelected = country.iso === selectedCountry.iso;
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={country.iso}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelectCountry(country)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                      isActive
                        ? "bg-blue-50 dark:bg-blue-950/50 text-blue-950 dark:text-blue-100"
                        : "text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/70"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center justify-center w-7 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-[10px] font-bold tracking-wider text-neutral-700 dark:text-neutral-200 shrink-0">
                        {country.iso}
                      </span>
                      <span className="truncate font-medium">
                        {country.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {country.dialCode}
                      </span>
                      {isSelected && (
                        <Check
                          size={14}
                          className="text-blue-600 dark:text-blue-400"
                        />
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export interface CountrySelectProps {
  value: string;
  onChange: (country: CountryDialEntry) => void;
  label?: string;
  error?: string;
  required?: boolean;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function CountrySelect({
  value,
  onChange,
  label,
  error,
  required = false,
  id,
  disabled = false,
  placeholder = "Sélectionner un pays",
  className = "",
}: CountrySelectProps) {
  const generatedId = useId();
  const triggerId = id || `${generatedId}-country`;
  const listboxId = `${generatedId}-country-listbox`;

  const selected = useMemo(() => {
    if (!value) return undefined;
    return (
      findCountryByIso(value) ||
      COUNTRIES.find((c) => c.name.toLowerCase() === value.trim().toLowerCase())
    );
  }, [value]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.dialCode.includes(q),
    );
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  const handleSelect = (country: CountryDialEntry) => {
    onChange(country);
    setOpen(false);
    setQuery("");
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length ? (prev + 1) % filtered.length : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex]);
    }
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {label && (
        <label
          htmlFor={triggerId}
          className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5"
        >
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border bg-white dark:bg-neutral-900 text-left text-xs transition-all ${
          error
            ? "border-red-500 ring-1 ring-red-500/30"
            : "border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Globe
            size={15}
            className="text-neutral-400 dark:text-neutral-500 shrink-0"
          />
          {selected ? (
            <>
              <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-[10px] font-bold tracking-wider text-neutral-700 dark:text-neutral-200 shrink-0">
                {selected.iso}
              </span>
              <span className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                {selected.name}
              </span>
            </>
          ) : (
            <span className="text-neutral-400 dark:text-neutral-500 truncate">
              {placeholder}
            </span>
          )}
        </span>
        <ChevronDown
          size={14}
          className={`text-neutral-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          onKeyDown={handleKeyDown}
          className="absolute left-0 right-0 z-50 mt-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-xl overflow-hidden"
        >
          <div className="p-2 border-b border-neutral-100 dark:border-neutral-800">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un pays…"
                aria-label="Rechercher un pays"
                className="w-full !h-9 !pl-9 !pr-3 !py-1.5 !rounded-lg !border !border-neutral-200 dark:!border-neutral-700 !bg-neutral-50 dark:!bg-neutral-800 !text-xs !text-neutral-900 dark:!text-neutral-100 placeholder:text-neutral-400 focus:!outline-none focus:!ring-2 focus:!ring-blue-500/30"
              />
            </div>
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Pays de résidence"
            className="max-h-56 overflow-y-auto py-1 divide-y divide-neutral-50 dark:divide-neutral-800/60"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Aucun pays trouvé pour « {query} »
              </li>
            ) : (
              filtered.map((country, idx) => {
                const isSelected = selected?.iso === country.iso;
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={country.iso}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(country)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                      isActive
                        ? "bg-blue-50 dark:bg-blue-950/50 text-blue-950 dark:text-blue-100"
                        : "text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/70"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center justify-center w-7 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-[10px] font-bold tracking-wider text-neutral-700 dark:text-neutral-200 shrink-0">
                        {country.iso}
                      </span>
                      <span className="truncate font-medium">
                        {country.name}
                      </span>
                    </div>
                    {isSelected && (
                      <Check
                        size={14}
                        className="text-blue-600 dark:text-blue-400 shrink-0"
                      />
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}
