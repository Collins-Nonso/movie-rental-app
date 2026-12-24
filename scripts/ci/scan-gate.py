"""Block critical findings and high findings with available fixes; report all findings."""
import json, sys
from pathlib import Path
def counts(report):
    if report.get('SchemaVersion') != 2 or report.get('ArtifactType') != 'container_image' or not isinstance(report.get('Results'),list):
        raise ValueError('Invalid or incomplete Trivy image report')
    totals={'critical':0,'high_fixable':0,'high_unfixed':0}
    for result in report['Results']:
        for item in result.get('Vulnerabilities') or []:
            severity=item.get('Severity')
            if severity=='CRITICAL':totals['critical']+=1
            elif severity=='HIGH':totals['high_fixable' if item.get('FixedVersion') else 'high_unfixed']+=1
    return totals
if __name__=='__main__':
    blocked=False
    if len(sys.argv)<2:raise SystemExit('No scan reports supplied')
    for name in sys.argv[1:]:
        result=counts(json.loads(Path(name).read_text()))
        print(Path(name).name,result)
        blocked |= bool(result['critical'] or result['high_fixable'])
    if blocked:raise SystemExit('Release blocked. Review and remediate CVEs; do not disable the gate.')
