import { Link } from "react-router-dom";
import { Bot } from "lucide-react";
import { Card, SectionHeader } from "./ui";

/** Entry point to the RAG assistant, with the active model and latest prediction. */
export default function AssistantCard({ model, predictions = [] }) {
  return (
    <section>
      <SectionHeader title="Ask your garden a question" />
      <Card className="space-y-3">
        <p className="text-sm text-muted-foreground">
          The assistant combines the selected plant's readings, species ranges, health status and latest prediction with
          retrieved horticulture documents. Measured values, model predictions and general advice are always labelled
          separately.
        </p>
        {model ? (
          <p className="text-xs text-muted-foreground">
            Active model: {model.name} v{model.version} · {model.algorithm_label} ({model.task_type} →{" "}
            {model.target_column})
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            No ML model is trained yet — the assistant still uses readings, ranges and knowledge documents.
          </p>
        )}
        {predictions[0] ? (
          <p className="text-xs text-muted-foreground">
            Latest prediction: {predictions[0].plant_name} →{" "}
            <span className="font-medium text-foreground">{predictions[0].prediction}</span>
          </p>
        ) : null}
        <Link to="/assistant" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          <Bot className="h-4 w-4" /> Open the assistant
        </Link>
      </Card>
    </section>
  );
}