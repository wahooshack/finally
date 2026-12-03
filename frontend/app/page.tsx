import { ChartPanel } from "../components/ChartPanel";
import { Header } from "../components/Header";
import { NotAvailableYet } from "../components/NotAvailableYet";
import { Panel } from "../components/Panel";
import { TradePanel } from "../components/TradePanel";
import { WatchlistPanel } from "../components/WatchlistPanel";

/** A framed panel that shows the shared placeholder line. */
function Placeholder({ title, id, className }: { title: string; id: string; className?: string }) {
  return (
    <Panel title={title} id={id} className={className}>
      <NotAvailableYet />
    </Panel>
  );
}

/** The final page grid (D-01). Below 1440 x 900 the chat is a 40px rail and the center scrolls (D-04). */
export default function Page() {
  return (
    <div className="grid h-dvh min-w-[1024px] grid-rows-[40px_minmax(0,1fr)] gap-2 p-2">
      <Header />
      <main className="grid min-h-0 grid-cols-[320px_minmax(0,1fr)_40px] gap-2 full:grid-cols-[320px_minmax(0,1fr)_320px]">
        <div className="flex min-h-0 flex-col gap-2">
          <WatchlistPanel />
          <TradePanel />
        </div>
        <div className="min-h-0 overflow-y-auto" data-testid="center-column">
          <div className="grid grid-cols-2 grid-rows-[320px_240px_240px_240px] gap-2 full:h-full full:grid-rows-[minmax(320px,5fr)_minmax(240px,3fr)_minmax(240px,3fr)]">
            <ChartPanel />
            <Placeholder title="Heatmap" id="heatmap" />
            <Placeholder title="P&L" id="pnl" />
            <Placeholder title="Positions" id="positions" className="col-span-2 full:col-span-1" />
            <Placeholder title="Trades" id="trades" className="col-span-2 full:col-span-1" />
          </div>
        </div>
        <Panel title="AI Chat" id="chat" rail>
          <NotAvailableYet display="hidden full:flex" />
        </Panel>
      </main>
    </div>
  );
}
