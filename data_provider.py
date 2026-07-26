import csv
import datetime
import os

CSV_PATH = "C:/Users/chaij/Downloads/antigravity/agy-cli-projects/hru_000010004_data.csv"

# Flux variables (summed during aggregation)
FLUX_VARS = [
    "PRECIPmm", "ETmm", "SURQ_GENmm", "GW_RCHGmm",
    "IRRmm", "WYLDmm", "LATQGENmm",
    "GW_Qmm",    # Shallow GW discharge (baseflow) to stream
    "GW_Q_Dmm",  # Deep aquifer GW discharge to stream
    "REVAPmm",   # Revaporation from shallow aquifer to unsaturated zone
]

# State variables (averaged during aggregation)
STATE_VARS = ["SW_ENDmm", "SA_STmm", "DA_STmm"]


def get_month_for_doy(doy, is_leap):
    """Helper to convert Julian Day of Year (1-366) to Month (1-12)."""
    year = 2000 if is_leap else 2001
    try:
        dt = datetime.datetime(year, 1, 1) + datetime.timedelta(days=doy - 1)
        return dt.month
    except Exception:
        if is_leap:
            limits = [31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335, 366]
        else:
            limits = [31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
        for m, limit in enumerate(limits):
            if doy <= limit:
                return m + 1
        return 12


def _sum_fluxes(records):
    return {v: sum(r[v] for r in records) for v in FLUX_VARS}


def _avg_states(records):
    n = len(records)
    return {v: sum(r[v] for r in records) / n for v in STATE_VARS}


class HRUDataProvider:
    def __init__(self, csv_path=CSV_PATH):
        self.csv_path = csv_path
        self.raw_data = []
        self.variables = []
        self.years_data = {}  # Year -> list of daily records
        self.load_data()

    def load_data(self):
        if not os.path.exists(self.csv_path):
            return

        with open(self.csv_path, 'r') as f:
            reader = csv.DictReader(f)
            self.variables = reader.fieldnames

            for row in reader:
                parsed_row = {
                    "LULC": row["LULC"],
                    "HRU": int(row["HRU"]),
                    "GIS": row["GIS"],
                    "SUB": int(row["SUB"]),
                    "MGT": int(row["MGT"]),
                    "MON": int(row["MON"]),
                    "Year": int(row["Year"]),
                    "AREAkm2": float(row["AREAkm2"]),
                }

                # Parse all flux and state variables safely
                for v in FLUX_VARS + STATE_VARS:
                    raw_val = row.get(v, "0.0") or "0.0"
                    try:
                        parsed_row[v] = float(raw_val)
                    except ValueError:
                        parsed_row[v] = 0.0

                self.raw_data.append(parsed_row)

                yr = parsed_row["Year"]
                if yr not in self.years_data:
                    self.years_data[yr] = []
                self.years_data[yr].append(parsed_row)

        # Map daily records to calendar months
        for yr, records in self.years_data.items():
            max_doy = max(rec["MON"] for rec in records)
            is_leap = (max_doy == 366)
            for rec in records:
                rec["Month"] = get_month_for_doy(rec["MON"], is_leap)

    # ─── Summary Stats ────────────────────────────────────────────────────────
    def get_summary_stats(self):
        if not self.raw_data:
            return {}

        num_years = len(self.years_data)

        annual_avgs = {v: sum(r[v] for r in self.raw_data) / num_years
                       for v in FLUX_VARS} if num_years else {v: 0 for v in FLUX_VARS}

        mean_states = {v: sum(r[v] for r in self.raw_data) / len(self.raw_data)
                       for v in STATE_VARS}

        hru_metadata = {
            "LULC": self.raw_data[0]["LULC"],
            "HRU": self.raw_data[0]["HRU"],
            "GIS": self.raw_data[0]["GIS"],
            "SUB": self.raw_data[0]["SUB"],
            "AREAkm2": self.raw_data[0]["AREAkm2"],
            "NumYears": num_years,
            "NumRecords": len(self.raw_data)
        }

        return {
            "metadata": hru_metadata,
            "annual_averages": annual_avgs,
            "mean_states": mean_states
        }

    # ─── Annual Aggregation ───────────────────────────────────────────────────
    def get_annual_data(self):
        annual_records = []
        for yr in sorted(self.years_data.keys()):
            records = self.years_data[yr]
            row = {"Year": yr}
            row.update(_sum_fluxes(records))
            row.update(_avg_states(records))
            annual_records.append(row)
        return annual_records

    # ─── Monthly Aggregation ──────────────────────────────────────────────────
    def get_monthly_data(self, year=None):
        """
        year=None or 'all' → long-term monthly climatology (avg across all years).
        year=N             → sequential monthly totals for simulation year N.
        """
        if year is not None and year != "all":
            year = int(year)
            records = self.years_data.get(year, [])

            months_grouped = {}
            for r in records:
                m = r["Month"]
                if m not in months_grouped:
                    months_grouped[m] = []
                months_grouped[m].append(r)

            monthly_records = []
            for m in sorted(months_grouped.keys()):
                m_recs = months_grouped[m]
                row = {"Month": m}
                row.update(_sum_fluxes(m_recs))
                row.update(_avg_states(m_recs))
                monthly_records.append(row)
            return monthly_records

        else:
            # Climatology: collect per-(year, month) sums/avgs, then average across years
            monthly_buckets = {m: {v: [] for v in FLUX_VARS + STATE_VARS}
                               for m in range(1, 13)}

            for yr, records in self.years_data.items():
                m_grouped = {}
                for r in records:
                    m = r["Month"]
                    if m not in m_grouped:
                        m_grouped[m] = []
                    m_grouped[m].append(r)

                for m, m_recs in m_grouped.items():
                    for v in FLUX_VARS:
                        monthly_buckets[m][v].append(sum(r[v] for r in m_recs))
                    for v in STATE_VARS:
                        monthly_buckets[m][v].append(
                            sum(r[v] for r in m_recs) / len(m_recs))

            climatology = []
            for m in range(1, 13):
                b = monthly_buckets[m]
                row = {"Month": m}
                for v in FLUX_VARS + STATE_VARS:
                    vals = b[v]
                    row[v] = sum(vals) / len(vals) if vals else 0.0
                climatology.append(row)
            return climatology

    # ─── Daily Data ───────────────────────────────────────────────────────────
    def get_daily_data(self, year):
        year = int(year)
        records = self.years_data.get(year, [])
        output = []
        for r in records:
            row = {"MON": r["MON"]}
            for v in FLUX_VARS + STATE_VARS:
                row[v] = r[v]
            output.append(row)
        return output
