'use client';
import { useState, useEffect, useRef } from 'react';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import type { MemoryNode, MemoryEdge } from '@flowtide/shared-types';
import * as d3 from 'd3';
import { Search, Trash2 } from 'lucide-react';

interface GraphData {
  nodes: MemoryNode[];
  edges: MemoryEdge[];
}

const TYPE_COLORS: Record<string, string> = {
  concept: '#0ea5e9',
  entity: '#8b5cf6',
  preference: '#f59e0b',
  fact: '#10b981',
};

export default function MemoryPage() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MemoryNode[]>([]);
  const [graph, setGraph] = useState<GraphData>({ nodes: [], edges: [] });
  const [selected, setSelected] = useState<MemoryNode | null>(null);
  const [loading, setLoading] = useState(false);

  const search = async (q: string) => {
    if (!q.trim()) { setResults([]); return; }
    setLoading(true);
    try {
      const r = await api.get<{ data: MemoryNode[] }>(`/memory/search?q=${encodeURIComponent(q)}&limit=20`);
      setResults(r.data);
    } finally {
      setLoading(false);
    }
  };

  const loadNeighbors = async (node: MemoryNode) => {
    setSelected(node);
    const r = await api.get<{ data: GraphData }>(`/memory/nodes/${node.id}/neighbors?hops=2`);
    setGraph(r.data);
  };

  const deleteNode = async (id: string) => {
    await api.delete(`/memory/nodes/${id}`);
    setGraph((g) => ({ nodes: g.nodes.filter((n) => n.id !== id), edges: g.edges.filter((e) => e.source_id !== id && e.target_id !== id) }));
    if (selected?.id === id) setSelected(null);
  };

  // D3 force graph
  useEffect(() => {
    if (!svgRef.current || graph.nodes.length === 0) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;

    const g = svg.append('g');

    // Zoom
    svg.call(
      d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.3, 3]).on('zoom', (e) => {
        g.attr('transform', e.transform.toString());
      }),
    );

    const sim = d3.forceSimulation(graph.nodes as d3.SimulationNodeDatum[])
      .force('link', d3.forceLink(graph.edges.map((e) => ({ source: e.source_id, target: e.target_id, weight: e.weight }))).id((d: d3.SimulationNodeDatum) => (d as MemoryNode).id).distance(120))
      .force('charge', d3.forceManyBody().strength(-300))
      .force('center', d3.forceCenter(width / 2, height / 2));

    // Edges
    const link = g.append('g').selectAll('line')
      .data(graph.edges)
      .join('line')
      .attr('stroke', '#334155')
      .attr('stroke-width', (d) => Math.max(1, d.weight))
      .attr('stroke-opacity', 0.6);

    // Edge labels
    const edgeLabel = g.append('g').selectAll('text')
      .data(graph.edges)
      .join('text')
      .text((d) => d.relation)
      .attr('font-size', 9)
      .attr('fill', '#64748b')
      .attr('text-anchor', 'middle');

    // Nodes
    const node = g.append('g').selectAll('circle')
      .data(graph.nodes)
      .join('circle')
      .attr('r', (d) => d.id === selected?.id ? 12 : 8)
      .attr('fill', (d) => TYPE_COLORS[d.type] ?? '#64748b')
      .attr('stroke', (d) => d.id === selected?.id ? 'white' : 'transparent')
      .attr('stroke-width', 2)
      .style('cursor', 'pointer')
      .on('click', (_e, d) => loadNeighbors(d as MemoryNode));

    // Node labels
    const label = g.append('g').selectAll('text')
      .data(graph.nodes)
      .join('text')
      .text((d) => d.label)
      .attr('font-size', 11)
      .attr('fill', 'white')
      .attr('text-anchor', 'middle')
      .attr('dy', 20);

    sim.on('tick', () => {
      link
        .attr('x1', (d: d3.SimulationLinkDatum<d3.SimulationNodeDatum>) => (d.source as d3.SimulationNodeDatum & { x: number }).x)
        .attr('y1', (d: d3.SimulationLinkDatum<d3.SimulationNodeDatum>) => (d.source as d3.SimulationNodeDatum & { y: number }).y)
        .attr('x2', (d: d3.SimulationLinkDatum<d3.SimulationNodeDatum>) => (d.target as d3.SimulationNodeDatum & { x: number }).x)
        .attr('y2', (d: d3.SimulationLinkDatum<d3.SimulationNodeDatum>) => (d.target as d3.SimulationNodeDatum & { y: number }).y);

      edgeLabel
        .attr('x', (d: d3.SimulationLinkDatum<d3.SimulationNodeDatum>) =>
          ((d.source as d3.SimulationNodeDatum & { x: number }).x + (d.target as d3.SimulationNodeDatum & { x: number }).x) / 2)
        .attr('y', (d: d3.SimulationLinkDatum<d3.SimulationNodeDatum>) =>
          ((d.source as d3.SimulationNodeDatum & { y: number }).y + (d.target as d3.SimulationNodeDatum & { y: number }).y) / 2);

      node
        .attr('cx', (d: d3.SimulationNodeDatum) => (d as d3.SimulationNodeDatum & { x: number }).x)
        .attr('cy', (d: d3.SimulationNodeDatum) => (d as d3.SimulationNodeDatum & { y: number }).y);

      label
        .attr('x', (d: d3.SimulationNodeDatum) => (d as d3.SimulationNodeDatum & { x: number }).x)
        .attr('y', (d: d3.SimulationNodeDatum) => (d as d3.SimulationNodeDatum & { y: number }).y);
    });

    return () => { sim.stop(); };
  }, [graph, selected]);

  return (
    <>
      <Header title="Memory" />
      <div className="flex-1 flex overflow-hidden">
        {/* Left panel — search */}
        <div className="w-72 border-r border-white/5 flex flex-col">
          <div className="p-4 border-b border-white/5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                value={query}
                onChange={(e) => { setQuery(e.target.value); void search(e.target.value); }}
                placeholder="Search memory..."
                className="w-full bg-surface rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 border border-white/10 focus:border-brand-500/50 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loading && <p className="text-slate-500 text-xs p-2">Searching...</p>}
            {results.map((node) => (
              <button
                key={node.id}
                onClick={() => loadNeighbors(node)}
                className="w-full text-left p-3 rounded-lg hover:bg-surface-raised transition-colors group"
              >
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: TYPE_COLORS[node.type] }} />
                  <span className="text-white text-sm font-medium truncate">{node.label}</span>
                </div>
                <p className="text-slate-500 text-xs line-clamp-2">{node.content}</p>
              </button>
            ))}
          </div>

          {/* Selected node detail */}
          {selected && (
            <div className="p-4 border-t border-white/5 bg-surface-raised">
              <div className="flex items-center justify-between mb-2">
                <span className="text-white text-sm font-medium">{selected.label}</span>
                <button onClick={() => deleteNode(selected.id)} className="text-slate-500 hover:text-red-400">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: TYPE_COLORS[selected.type] + '33', color: TYPE_COLORS[selected.type] }}>
                {selected.type}
              </span>
              <p className="text-slate-400 text-xs mt-2 line-clamp-4">{selected.content}</p>
            </div>
          )}
        </div>

        {/* Graph canvas */}
        <div className="flex-1 relative bg-surface">
          {graph.nodes.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center text-slate-500">
              <div className="text-center">
                <p className="font-medium mb-1">No graph loaded</p>
                <p className="text-sm">Search for a memory node and click it to explore its graph</p>
              </div>
            </div>
          ) : (
            <svg ref={svgRef} className="w-full h-full" />
          )}
          {/* Legend */}
          <div className="absolute bottom-4 right-4 bg-surface-raised rounded-lg p-3 border border-white/5 space-y-1.5">
            {Object.entries(TYPE_COLORS).map(([type, color]) => (
              <div key={type} className="flex items-center gap-2 text-xs text-slate-400">
                <div className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
                {type}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
