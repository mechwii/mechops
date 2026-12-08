import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const link = z.object({
  title: z.string(),
  url: z.string().url(),
  author: z.string().optional(),
});

const video = z.object({
  title: z.string(),
  url: z.string().url(),
  channel: z.string().optional(),
  lang: z.enum(['fr', 'en']).default('fr'),
});

const quizItem = z.object({
  q: z.string(),
  options: z.array(z.string()).min(2),
  answer: z.number().int().min(0),
  explain: z.string().optional(),
});

const modules = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/modules' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    track: z.string(),
    order: z.number(),
    kind: z.enum(['lesson', 'lab']),
    level: z.enum(['fondamental', 'intermediaire', 'avance', 'expert']),
    duration: z.number().int().positive(),
    objectives: z.array(z.string()).default([]),
    prerequisites: z.array(z.string()).default([]),
    environment: z
      .object({ name: z.string(), url: z.string().url().optional(), note: z.string().optional() })
      .optional(),
    tasks: z.array(z.object({ title: z.string(), detail: z.string().optional() })).default([]),
    quiz: z.array(quizItem).default([]),
    sources: z.array(link).default([]),
    videos: z.array(video).default([]),
  }),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number(),
    level: z.enum(['fondamental', 'intermediaire', 'avance', 'expert']),
    duration: z.string(),
    repo: z.string(),
    tracks: z.array(z.string()),
    stack: z.array(z.string()),
    deliverables: z.array(z.string()),
    acceptance: z.array(z.string()),
    stretch: z.array(z.string()).default([]),
  }),
});

export const collections = { modules, projects };
