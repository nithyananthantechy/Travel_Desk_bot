import { query } from './pool';
import type { TicketUpload } from '../types';

export async function createTicketUpload(params: {
  travelRequestId: string;
  fileName: string;
  filePath: string;
  fileSizeBytes?: number | null;
  uploadedBySlackId: string;
}): Promise<TicketUpload> {
  const { rows } = await query<TicketUpload>(
    `INSERT INTO ticket_uploads (travel_request_id, file_name, file_path, file_size_bytes, uploaded_by_slack_id)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [
      params.travelRequestId,
      params.fileName,
      params.filePath,
      params.fileSizeBytes ?? null,
      params.uploadedBySlackId,
    ]
  );
  return rows[0];
}

export async function getTicketsByRequestId(travelRequestId: string): Promise<TicketUpload[]> {
  const { rows } = await query<TicketUpload>(
    'SELECT * FROM ticket_uploads WHERE travel_request_id = $1 ORDER BY uploaded_at DESC',
    [travelRequestId]
  );
  return rows;
}
