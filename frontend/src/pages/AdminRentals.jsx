import { AdminResource, CustomerCell, ViewRecordButton, displayUser } from '../components/AdminRecords.jsx';
import { Details } from '../components/AdminTools.jsx';
import { StatusBadge } from '../components/Status.jsx';
import { recordId } from '../utils/admin.js';
import { linkedId } from '../utils/reports.js';
import { formatKobo, formatDate } from '../utils/format.js';

const movieTitle=r=>r.movie?.title??r.movieTitle??'—';
function RentalDetails(r){
  return <>
    <div className="detail-intro"><div><h3>{movieTitle(r)}</h3><p>Rental {recordId(r)}</p></div><StatusBadge status={r.status}/></div>
    <div className="transaction-amount"><span>Rental charge</span><strong>{formatKobo(r.rentalPriceKobo)}</strong><span>{r.currency??'—'}</span></div>
    <Details fields={[['Customer',displayUser(r.user)],['Customer email',r.user?.email],['Movie ID',linkedId(r.movie)],
      ['Rental duration',Number.isSafeInteger(r.rentalDurationHours)?r.rentalDurationHours+' hours':null],
      ['Start',formatDate(r.startDate,true)],['End',formatDate(r.endDate,true)],['Transaction ID',linkedId(r.transaction)],['Created',formatDate(r.createdAt,true)]]}/>
    <p className="muted-note">Read-only rental history. Status and access are controlled by the backend.</p>
  </>;
}
export default function AdminRentals(){
  return <AdminResource resource="rentals" title="Rental management" description="Inspect customer rental history and recorded access periods."
    filterDefinitions={[{key:'status',label:'Status',options:[['','All statuses'],['active','Active'],['expired','Expired']]}]}
    columns={['Movie','Customer','Charge','Start','End','Status','Actions']}
    renderRow={(r,view)=><tr key={recordId(r)}><td><strong>{movieTitle(r)}</strong><small className="record-id">{recordId(r)}</small></td><td><CustomerCell user={r.user}/></td>
      <td className="amount-cell">{formatKobo(r.rentalPriceKobo)}</td><td>{formatDate(r.startDate,true)}</td><td>{formatDate(r.endDate,true)}</td>
      <td><StatusBadge status={r.status}/></td><td><ViewRecordButton onClick={view} name={recordId(r)}/></td></tr>}
    detailTitle="Rental details" renderDetails={RentalDetails}/>;
}
