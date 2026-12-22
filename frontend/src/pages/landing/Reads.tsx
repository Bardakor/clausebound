import { SourceContext } from '@/components/Fact'
import { InvoiceDocument } from '@/components/InvoiceDocument'
import { Plane, Scene } from '@/components/Scene'
import { useSource } from '@/lib/useSource'
import { Values } from '../claim/Readings'
import { GLASSES } from './shown'

const { invoice_text: invoice, result } = GLASSES
const LINES = invoice.split('\n')
const TOTAL = [{ fields: ['total_cents'] }]

/** What was read from an invoice. Pointing at a value marks its line on the paper in front. */
export function Reads() {
  const { paper, source, marked } = useSource(invoice, result.extraction?.evidence, TOTAL)
  const [line = 0] = marked
  return (
    <SourceContext value={source}>
      <Scene>
        <Plane
          depth="middle"
          className="p-5 max-lg:pb-14 sm:p-7 sm:max-lg:pb-16 lg:col-[1/9] lg:mt-18 lg:pr-[calc(50%+1.75rem)]"
        >
          <h3 className="mb-4 text-lg font-medium">What was read</h3>
          <Values header={result.extraction?.header ?? {}} />
        </Plane>
        <Plane depth="front" className="max-lg:-mt-8 max-lg:ml-5 sm:max-lg:ml-16 lg:col-[5/13]">
          <div ref={paper}>
            <InvoiceDocument text={invoice} marked={marked} suspicious={[]} />
          </div>
        </Plane>
        <Plane depth="float" className="px-4 py-3 max-lg:hidden lg:col-[9/13] lg:-mr-6 lg:mb-7 lg:self-end">
          <p className="text-xs text-print-soft">
            {line ? `Found word for word on line ${line}` : 'Point at a value'}
          </p>
          <p className="mt-0.5 truncate font-mono text-xs">
            {LINES[line - 1]?.trim().replace(/\s{3,}/g, '   ')}
          </p>
        </Plane>
      </Scene>
    </SourceContext>
  )
}
