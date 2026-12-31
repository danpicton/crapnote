<script lang="ts">
	// Stands in for the Milkdown editor where a test only needs the note's text.
	let { value }: { value: string } = $props();
</script>

<div data-testid="reader">{value}</div>
