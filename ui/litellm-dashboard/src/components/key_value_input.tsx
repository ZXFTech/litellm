import React from "react";
import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    name: "Header Name",
    value: "Header Value",
    add: "Add Header",
    remove: "Remove header {index}",
  },
  "zh-CN": {
    name: "请求头名称",
    value: "请求头值",
    add: "添加请求头",
    remove: "删除第 {index} 个请求头",
  },
};

export type KeyValuePair = readonly [string, string];

interface KeyValueInputProps {
  value?: readonly KeyValuePair[];
  onChange?: (value: readonly KeyValuePair[]) => void;
}

const KeyValueInput: React.FC<KeyValueInputProps> = ({ value = [], onChange }) => {
  const t = useMessages(copy);
  const handleAdd = () => onChange?.([...value, ["", ""]]);

  const handleRemove = (index: number) => onChange?.(value.filter((_, i) => i !== index));

  const handleChange = (index: number, pair: KeyValuePair) =>
    onChange?.(value.map((existing, i) => (i === index ? pair : existing)));

  return (
    <div className="space-y-2">
      {value.map(([key, val], index) => (
        <div key={index} className="flex items-center gap-2">
          <Input placeholder={t("name")} value={key} onChange={(e) => handleChange(index, [e.target.value, val])} />
          <Input placeholder={t("value")} value={val} onChange={(e) => handleChange(index, [key, e.target.value])} />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => handleRemove(index)}
            aria-label={t("remove", { index: index + 1 })}
          >
            <Minus />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={handleAdd}>
        <Plus />
        {t("add")}
      </Button>
    </div>
  );
};

export default KeyValueInput;
