import { createPlanner, planError, type DistrictRequest, type DistrictReply } from './districtPlanner'

const plan = createPlanner()
self.onmessage = ({ data }: MessageEvent<DistrictRequest>) => {
  let reply: DistrictReply
  try { reply = { id: data.id, scan: plan(data) } }
  catch (error) { reply = { id: data.id, error: planError(error) } }
  self.postMessage(reply)
}
