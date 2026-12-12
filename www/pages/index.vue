<script setup lang="ts">
  import { Star } from '@lucide/vue';
  import { Badge } from '@/components/ui/badge';
  import { Button } from '@/components/ui/button';

  const GITHUB_URL =
    'https://github.com/vinayakkulkarni/vue-nuxt-best-practices';
  const INSTALL_COMMAND =
    'npx skills add vinayakkulkarni/vue-nuxt-best-practices';

  const starCount = ref<number | null>(null);

  onMounted(async () => {
    try {
      const response = await fetch(
        'https://api.github.com/repos/vinayakkulkarni/vue-nuxt-best-practices',
      );
      const data = await response.json();
      if (data.stargazers_count) {
        starCount.value = data.stargazers_count;
      }
    } catch {
      starCount.value = null;
    }
  });

  function formatStars(count: number) {
    if (count >= 1000) {
      return `${(count / 1000).toFixed(1)}k`;
    }
    return count.toString();
  }
</script>

<template>
  <div
    class="flex min-h-screen flex-col items-center justify-center px-6 py-24"
  >
    <div class="fixed top-4 right-4">
      <ThemeToggle />
    </div>

    <main class="flex max-w-2xl flex-col items-center gap-8 text-center">
      <a
        :href="GITHUB_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="group"
      >
        <Badge
          variant="secondary"
          class="transition-colors group-hover:bg-accent"
        >
          <Star class="h-3.5 w-3.5" aria-hidden="true" />
          <span v-if="starCount !== null"
            >{{ formatStars(starCount) }} stars on GitHub</span
          >
          <span v-else>Star on GitHub</span>
        </Badge>
      </a>

      <div class="flex flex-col items-center gap-4">
        <h1 class="text-4xl font-bold tracking-tight sm:text-5xl">
          Vue & Nuxt Skills<br />for Claude Code
        </h1>
        <p class="max-w-lg text-lg text-muted-foreground">
          AI agent skills for reactivity, component performance, data fetching,
          SSR patterns, and full-stack best practices. Built for Vue and Nuxt
          developers.
        </p>
      </div>

      <div class="flex w-full max-w-xl flex-col gap-2">
        <CopyCommand :command="INSTALL_COMMAND" />
        <p class="text-xs text-muted-foreground">
          Installs Vue & Nuxt skills to your Claude Code project
        </p>
      </div>

      <Button
        as="a"
        :href="GITHUB_URL"
        target="_blank"
        rel="noopener noreferrer"
        size="lg"
      >
        <!-- lucide 1.x dropped brand icons, so the GitHub mark is inlined -->
        <svg
          class="mr-2 h-4 w-4"
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
          />
        </svg>
        View on GitHub
      </Button>
    </main>

    <footer
      class="mt-16 flex items-center justify-center gap-2 text-sm text-muted-foreground"
    >
      <span>Built by</span>
      <a
        href="https://vinayakkulkarni.dev"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-1.5 underline underline-offset-4 hover:text-foreground"
      >
        Vinayak Kulkarni
      </a>
    </footer>
  </div>
</template>
