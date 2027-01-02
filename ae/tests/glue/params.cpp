// Runs one effect's real ParamsSetup with a stand-in host and prints every control: id, place in Effect Controls, name.
#include MAIN
#include <cstdio>
static std::vector<PF_ParamDef> L;
static PF_Err addParam(PF_ProgPtr, PF_ParamIndex, PF_ParamDefPtr d) { L.push_back(*d); return 0; }
int main() {
  PF_InData in; memset(&in, 0, sizeof in); in.inter.add_param = addParam;
  PF_OutData o; memset(&o, 0, sizeof o);
  if (ParamsSetup(&in, &o) || (int)L.size() + 1 != o.num_params) return 1;
  for (size_t i = 0; i < L.size(); i++) {
    if (PO(L[i].uu.id) != (int)i + 1) return 2;      // values would be read from the wrong control
    printf("%d\t%d\t%s\n", (int)L[i].uu.id, (int)i + 1, L[i].PF_DEF_NAME);
  }
  return 0;
}
