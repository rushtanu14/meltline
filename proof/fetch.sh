#!/bin/sh
# Downloads every raw input (about 3 MB). No account or key needed.
set -eu
cd "$(dirname "$0")"; mkdir -p dl
get() { [ -s "dl/$1" ] || curl -fsSL -o "dl/$1" "$2"; }
get school.parquet "https://oedi-data-lake.s3.amazonaws.com/nrel-pds-building-stock/end-use-load-profiles-for-us-building-stock/2025/comstock_amy2018_release_2/timeseries_individual_buildings/by_state/upgrade=0/state=CA/39231-0.parquet"
OM="https://archive-api.open-meteo.com/v1/archive?latitude=38.58&longitude=-121.49&hourly=temperature_2m,wet_bulb_temperature_2m,shortwave_radiation&timezone=Etc%2FGMT%2B8"
get wx2018.json "$OM&start_date=2018-01-01&end_date=2018-12-31"
get wx2022.json "$OM&start_date=2022-07-01&end_date=2022-09-10"
for d in 20220712 20220713 20220905 20220906; do for k in co2 demand; do get "caiso_${d}_$k.csv" "https://www.caiso.com/outlook/history/$d/$k.csv"; done; done
# Sacramento County totals for each commercial building type (about 140 MB). Used by profiles.py for the city scan.
CS="https://oedi-data-lake.s3.amazonaws.com/nrel-pds-building-stock/end-use-load-profiles-for-us-building-stock/2025/comstock_amy2018_release_2/timeseries_aggregates/by_county/upgrade=0/county=G0600670"
for t in smalloffice mediumoffice largeoffice retailstandalone retailstripmall primaryschool secondaryschool smallhotel largehotel quickservicerestaurant fullservicerestaurant hospital outpatient; do get "cs_$t.csv" "$CS/up0-g0600670-$t.csv"; done
ls dl
