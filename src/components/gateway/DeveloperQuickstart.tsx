import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Copy, ExternalLink, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { GENERATE_URL, generationSnippets, type SnippetLanguage } from "@/lib/developer-quickstart";

export function DeveloperQuickstart({ application, referenceLink = true }: { application?: string | undefined; referenceLink?: boolean }) {
  const [language, setLanguage] = useState<SnippetLanguage>("curl");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const snippets = generationSnippets(application);
  async function copy() {
    try { await navigator.clipboard.writeText(snippets[language]); setCopied(true); setCopyError(false); setTimeout(() => setCopied(false), 1800); }
    catch { setCopyError(true); }
  }
  return <section className="min-w-0 space-y-4 border-t border-border py-6" aria-labelledby="quickstart-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="quickstart-heading" className="flex items-center gap-2 text-xl font-medium"><Terminal className="h-5 w-5 text-runtime" />Send your first request</h2>
      {referenceLink && <Button variant="outline" size="sm" asChild><Link to="/docs/api/generate">API reference <ExternalLink className="h-4 w-4" /></Link></Button>}
    </div>
    <div className="flex flex-wrap gap-2 font-mono text-xs"><span className="text-verified">POST</span><code className="break-all">{GENERATE_URL}</code></div>
    <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
      <li>Create an application and an API key in the same environment. Application-scoped keys are preferable.</li>
      <li>Store the key as <code className="text-foreground">FORTUNE_GATEWAY_KEY</code> in your server environment; never ship it to a browser or mobile client.</li>
      <li>{application ? <>Application <code className="text-foreground">{application}</code> is selected below.</> : <>Replace <code className="text-foreground">your-application-slug</code> with your application's slug.</>} These examples make real, metered requests—not sandbox simulations.</li>
    </ol>
    <Tabs value={language} onValueChange={value => { setLanguage(value as SnippetLanguage); setCopied(false); setCopyError(false); }}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <TabsList aria-label="Snippet language"><TabsTrigger value="curl">cURL</TabsTrigger><TabsTrigger value="js">Node.js</TabsTrigger><TabsTrigger value="py">Python</TabsTrigger></TabsList>
        <Button variant="outline" size="sm" onClick={copy} aria-label="Copy request snippet">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy"}</Button>
      </div>
      {(["curl", "js", "py"] as const).map(lang => <TabsContent key={lang} value={lang}><pre className="max-w-full overflow-x-auto rounded-sm border border-border bg-card p-4 font-mono text-xs leading-6" tabIndex={0} aria-label={`${lang} request snippet`}><code>{snippets[lang]}</code></pre></TabsContent>)}
    </Tabs>
    <p role="status" className="text-xs text-muted-foreground">{copyError ? "Clipboard unavailable. Select and copy the snippet directly." : copied ? "Snippet copied." : "Generation waits for completion. There is no automatic client retry in these examples."}</p>
  </section>;
}