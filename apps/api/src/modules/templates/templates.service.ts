import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { validateWorkflowGraph } from '../workflows/workflow-graph';

type TemplateDefinition = {
  id: string;
  name: string;
  description: string;
  category: string;
  requiresCredential?: boolean;
  graph: { nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>>; viewport: { x: number; y: number; zoom: number } };
};

const templates: TemplateDefinition[] = [
  {
    id: 'hello-world',
    name: 'Hello World',
    description: 'A simple manual trigger that writes a message to the execution log.',
    category: 'Getting started',
    graph: {
      nodes: [
        { id: 'trigger', type: 'input', position: { x: 80, y: 140 }, data: { label: 'Manual Trigger', nodeType: 'trigger.manual' } },
        { id: 'log', type: 'default', position: { x: 360, y: 140 }, data: { label: 'Log greeting', nodeType: 'output.log', message: 'Hello from FlowForge!' } },
      ],
      edges: [{ id: 'trigger-log', source: 'trigger', target: 'log' }],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  },
  {
    id: 'condition-router',
    name: 'Condition Router',
    description: 'Route execution to an approved or rejected path using a boolean condition.',
    category: 'Logic',
    graph: {
      nodes: [
        { id: 'trigger', type: 'input', position: { x: 80, y: 160 }, data: { label: 'Manual Trigger', nodeType: 'trigger.manual' } },
        { id: 'condition', type: 'condition', position: { x: 350, y: 160 }, data: { label: 'Status is approved?', nodeType: 'logic.condition', key: 'status', operator: 'equals', value: 'approved' } },
        { id: 'approved', type: 'default', position: { x: 620, y: 70 }, data: { label: 'Approved path', nodeType: 'output.log', message: 'Request approved.' } },
        { id: 'rejected', type: 'default', position: { x: 620, y: 270 }, data: { label: 'Rejected path', nodeType: 'output.log', message: 'Request rejected.' } },
      ],
      edges: [
        { id: 'trigger-condition', source: 'trigger', target: 'condition' },
        { id: 'condition-approved', source: 'condition', sourceHandle: 'true', target: 'approved' },
        { id: 'condition-rejected', source: 'condition', sourceHandle: 'false', target: 'rejected' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  },
  {
    id: 'ai-summary',
    name: 'AI Summary',
    description: 'Summarize a payload using an OpenAI credential and write the result to execution state.',
    category: 'AI',
    requiresCredential: true,
    graph: {
      nodes: [
        { id: 'trigger', type: 'input', position: { x: 80, y: 150 }, data: { label: 'Manual Trigger', nodeType: 'trigger.manual' } },
        { id: 'ai', type: 'default', position: { x: 360, y: 150 }, data: { label: 'Summarize payload', nodeType: 'ai.generate', credentialId: '__CREDENTIAL_ID__', model: 'gpt-4o-mini', prompt: 'Summarize this payload clearly:\n{{payload}}', outputKey: 'summary' } },
        { id: 'log', type: 'default', position: { x: 660, y: 150 }, data: { label: 'Log summary', nodeType: 'output.log', message: 'AI summary generated.' } },
      ],
      edges: [
        { id: 'trigger-ai', source: 'trigger', target: 'ai' },
        { id: 'ai-log', source: 'ai', target: 'log' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  },
];

@Injectable()
export class TemplatesService {
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {}

  async list(userId: string, workspaceId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    return templates.map(({ graph, ...metadata }) => metadata);
  }

  async createWorkflow(
    userId: string,
    workspaceId: string,
    templateId: string,
    input: { name: string; credentialId?: string },
  ) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const template = templates.find((item) => item.id === templateId);
    if (!template) throw new NotFoundException('Workflow template not found.');
    const graph = structuredClone(template.graph);
    if (template.requiresCredential) {
      if (!input.credentialId) throw new BadRequestException('Choose an OpenAI credential for this template.');
      const credential = await this.prisma.workspaceCredential.findFirst({
        where: { id: input.credentialId, workspaceId, provider: 'openai' },
        select: { id: true },
      });
      if (!credential) throw new BadRequestException('The selected OpenAI credential does not belong to this workspace.');
      for (const node of graph.nodes) {
        const data = node.data as Record<string, unknown> | undefined;
        if (data?.credentialId === '__CREDENTIAL_ID__') data.credentialId = credential.id;
      }
    }
    const validatedGraph = validateWorkflowGraph(graph);
    return this.prisma.workflow.create({
      data: {
        workspaceId,
        name: input.name.trim(),
        versions: { create: { version: 1, graph: validatedGraph as object } },
      },
      include: { versions: true },
    });
  }
}
