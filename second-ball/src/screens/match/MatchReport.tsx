import { useGame, nav } from '../../store/game';
import { Empty, Modal } from '../../ui/kit';
import { Summary } from './FullTime';
export function MatchReport({ fixtureId }: { fixtureId: number }) { const [s] = useGame(), f = s.fixtures[fixtureId]; return <Modal size="full" title="Match report" onClose={nav().close}><div className="-m-5">{f?.result ? <Summary s={s} f={f} /> : <Empty>This match has not been played yet.</Empty>}</div></Modal>; }
